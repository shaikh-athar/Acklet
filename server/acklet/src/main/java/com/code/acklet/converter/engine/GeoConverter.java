package com.code.acklet.converter.engine;

import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Geographic format converter handling GPX and KML -> GeoJSON (RFC 7946), JSON, and CSV.
 * Uses XXE-hardened DOM parsing and preserves UTF-8 international text and emoji.
 */
@Slf4j
public final class GeoConverter {

    private static final String[] GPX_CSV_HEADERS = {
            "type", "name", "latitude", "longitude", "elevation", "time", "segment",
            "route_name", "track_type", "desc", "sym", "heart_rate", "cadence"
    };

    private static final String[] KML_CSV_HEADERS = {
            "type", "name", "longitude", "latitude", "coordinates", "holes", "description", "folder_path",
            "timestamp", "timespan_begin", "timespan_end", "style_url", "extended_data"
    };

    public record GeoConversionReport(
            int featureCount,
            int pointCount,
            int emptySegments,
            int skippedNoGeometry,
            List<String> warnings) {}

    private static final ObjectMapper COMPACT_JSON_MAPPER = new ObjectMapper();

    private GeoConverter() {}

    // ──────────────────────────────────────────────────────────────
    // GPX CONVERSIONS
    // ──────────────────────────────────────────────────────────────

    public static GeoConversionReport convertGpxToGeoJson(Path source, Path target, ObjectMapper mapper) throws IOException {
        ParsedGpx gpx = parseGpx(source);
        String fileName = fileNameOf(source);
        List<String> warnings = new ArrayList<>();
        List<Map<String, Object>> features = new ArrayList<>();
        int emptySegs = 0;
        int missingElePoints = 0;

        for (Map<String, Object> wpt : gpx.waypoints) {
            if (!wpt.containsKey("elevation")) missingElePoints++;
            Map<String, Object> props = buildGpxPointProps("waypoint", wpt);
            Map<String, Object> geom = Map.of("type", "Point", "coordinates", toGeoCoord(wpt));
            features.add(geoFeature(geom, props));
        }

        for (Map<String, Object> rte : gpx.routes) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> pts = (List<Map<String, Object>>) rte.get("points");
            Map<String, Object> props = new LinkedHashMap<>();
            props.put("feature_type", "route");
            copyGpxContainerProps(rte, props);
            List<List<Double>> coords = toGeoCoordList(pts);
            List<Object> pointNames = new ArrayList<>(pts.size());
            boolean hasPointName = false;
            List<Object> coordTimes = new ArrayList<>(pts.size());
            boolean hasTime = false;
            for (Map<String, Object> pt : pts) {
                if (!pt.containsKey("elevation")) missingElePoints++;
                String pName = str(pt.get("name"));
                if (!pName.isEmpty()) {
                    hasPointName = true;
                    pointNames.add(pName);
                } else {
                    pointNames.add(null);
                }
                String pTime = str(pt.get("time"));
                if (!pTime.isEmpty()) {
                    hasTime = true;
                    coordTimes.add(pTime);
                } else {
                    coordTimes.add(null);
                }
            }
            if (hasPointName) props.put("point_names", pointNames);
            if (hasTime) props.put("coordTimes", coordTimes);

            Map<String, Object> geom;
            if (coords.size() >= 2) {
                geom = Map.of("type", "LineString", "coordinates", coords);
            } else if (coords.size() == 1) {
                String msg = "GPX route '" + str(rte.get("name")) + "' in " + fileName
                        + " has only 1 point; emitting GeoJSON Point geometry.";
                warnings.add(msg);
                log.warn(msg);
                geom = Map.of("type", "Point", "coordinates", coords.get(0));
            } else {
                String msg = "GPX route '" + str(rte.get("name")) + "' in " + fileName
                        + " is empty (0 points); preserving feature with null geometry.";
                warnings.add(msg);
                log.warn(msg);
                geom = null;
            }
            features.add(geoFeature(geom, props));
        }

        for (Map<String, Object> trk : gpx.tracks) {
            @SuppressWarnings("unchecked")
            List<List<Map<String, Object>>> segs = (List<List<Map<String, Object>>>) trk.get("segments");
            String trkName = str(trk.get("name"));

            List<List<List<Double>>> multiCoords = new ArrayList<>();
            List<Integer> emptySegmentNumbers = new ArrayList<>();
            List<Object> lineTimes = new ArrayList<>();
            List<Object> lineHrs = new ArrayList<>();
            List<Object> lineCads = new ArrayList<>();
            boolean hasLineTimes = false;
            boolean hasLineHrs = false;
            boolean hasLineCads = false;

            List<Integer> singlePointSegNumbers = new ArrayList<>();
            List<Map<String, Object>> singlePointEntries = new ArrayList<>();

            for (int s = 0; s < segs.size(); s++) {
                List<Map<String, Object>> seg = segs.get(s);
                if (seg.isEmpty()) {
                    emptySegs++;
                    emptySegmentNumbers.add(s + 1);
                    String msg = "GPX track '" + trkName + "' segment #" + (s + 1)
                            + " in " + fileName + " is empty; recorded in properties.empty_segments.";
                    warnings.add(msg);
                    log.warn(msg);
                    continue;
                }
                for (Map<String, Object> pt : seg) {
                    if (!pt.containsKey("elevation")) missingElePoints++;
                }
                if (seg.size() == 1) {
                    singlePointSegNumbers.add(s + 1);
                    singlePointEntries.add(seg.get(0));
                    continue;
                }
                multiCoords.add(toGeoCoordList(seg));
                for (Map<String, Object> pt : seg) {
                    String ptTime = emptyToNull(str(pt.get("time")));
                    if (ptTime != null) hasLineTimes = true;
                    lineTimes.add(ptTime);

                    Number hr = extractPointNumericExt(pt, "hr", "heartrate");
                    if (hr != null) hasLineHrs = true;
                    lineHrs.add(hr);

                    Number cad = extractPointNumericExt(pt, "cad", "cadence");
                    if (cad != null) hasLineCads = true;
                    lineCads.add(cad);
                }
            }

            if (!multiCoords.isEmpty()) {
                Map<String, Object> props = new LinkedHashMap<>();
                props.put("feature_type", "track");
                copyGpxContainerProps(trk, props);
                props.put("segment_count", segs.size());
                if (!emptySegmentNumbers.isEmpty()) props.put("empty_segments", emptySegmentNumbers);
                if (hasLineTimes) props.put("coordTimes", lineTimes);
                if (hasLineHrs) props.put("heartrates", lineHrs);
                if (hasLineCads) props.put("cadences", lineCads);

                Map<String, Object> geom = multiCoords.size() == 1
                        ? Map.of("type", "LineString", "coordinates", multiCoords.get(0))
                        : Map.of("type", "MultiLineString", "coordinates", multiCoords);
                features.add(geoFeature(geom, props));
            }

            for (int i = 0; i < singlePointEntries.size(); i++) {
                int segNum = singlePointSegNumbers.get(i);
                Map<String, Object> pt = singlePointEntries.get(i);
                String msg = "GPX track '" + trkName + "' segment #" + segNum + " in " + fileName
                        + " has 1 point; emitting Point feature instead of duplicating coordinates.";
                warnings.add(msg);
                log.warn(msg);

                Map<String, Object> ptProps = new LinkedHashMap<>();
                ptProps.put("feature_type", "track");
                copyGpxContainerProps(trk, ptProps);
                ptProps.put("segment", segNum);
                ptProps.put("segment_count", segs.size());
                if (multiCoords.isEmpty() && !emptySegmentNumbers.isEmpty()) {
                    ptProps.put("empty_segments", emptySegmentNumbers);
                }
                String ptTime = emptyToNull(str(pt.get("time")));
                if (ptTime != null) ptProps.put("coordTimes", List.of(ptTime));
                Number hr = extractPointNumericExt(pt, "hr", "heartrate");
                if (hr != null) ptProps.put("heartrates", List.of(hr));
                Number cad = extractPointNumericExt(pt, "cad", "cadence");
                if (cad != null) ptProps.put("cadences", List.of(cad));

                Map<String, Object> ptGeom = Map.of("type", "Point", "coordinates", toGeoCoord(pt));
                features.add(geoFeature(ptGeom, ptProps));
            }

            if (multiCoords.isEmpty() && singlePointEntries.isEmpty()) {
                Map<String, Object> props = new LinkedHashMap<>();
                props.put("feature_type", "track");
                copyGpxContainerProps(trk, props);
                props.put("segment_count", segs.size());
                if (!emptySegmentNumbers.isEmpty()) props.put("empty_segments", emptySegmentNumbers);
                String msg = "GPX track '" + trkName + "' in " + fileName
                        + " has no coordinate points; emitting Feature with null geometry.";
                warnings.add(msg);
                log.warn(msg);
                features.add(geoFeature(null, props));
            }
        }

        if (missingElePoints > 0) {
            String msg = "GPX -> GeoJSON note: " + missingElePoints + " point(s) in " + fileName
                    + " omit <ele>; exported with 2D [lon, lat] coordinates.";
            warnings.add(msg);
            log.warn(msg);
        }

        Map<String, Object> meta = new LinkedHashMap<>();
        if (!gpx.version.isEmpty()) meta.put("version", gpx.version);
        if (!gpx.creator.isEmpty()) meta.put("creator", gpx.creator);
        meta.putAll(gpx.metadata);

        Map<String, Object> fc = new LinkedHashMap<>();
        fc.put("type", "FeatureCollection");
        if (!meta.isEmpty()) fc.put("metadata", meta);
        fc.put("features", features);
        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            mapper.writeValue(writer, fc);
        }
        return new GeoConversionReport(features.size(), gpx.totalPoints, emptySegs, 0, warnings);
    }

    public static GeoConversionReport convertGpxToJson(Path source, Path target, ObjectMapper mapper) throws IOException {
        ParsedGpx gpx = parseGpx(source);
        String fileName = fileNameOf(source);
        List<String> warnings = new ArrayList<>();
        for (Map<String, Object> trk : gpx.tracks) {
            String trkName = str(trk.get("name"));
            @SuppressWarnings("unchecked")
            List<List<Map<String, Object>>> segs = (List<List<Map<String, Object>>>) trk.get("segments");
            for (int s = 0; s < segs.size(); s++) {
                if (segs.get(s).isEmpty()) {
                    String msg = "GPX -> JSON track '" + trkName + "' segment #" + (s + 1)
                            + " in " + fileName + " is empty (preserved as []).";
                    warnings.add(msg);
                    log.warn(msg);
                }
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        if (!gpx.version.isEmpty()) out.put("version", gpx.version);
        if (!gpx.creator.isEmpty()) out.put("creator", gpx.creator);
        if (!gpx.metadata.isEmpty()) out.put("metadata", gpx.metadata);
        out.put("waypoints", gpx.waypoints);
        out.put("routes", gpx.routes);
        out.put("tracks", gpx.tracks);

        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            mapper.writeValue(writer, out);
        }
        return new GeoConversionReport(
                gpx.waypoints.size() + gpx.routes.size() + gpx.tracks.size(),
                gpx.totalPoints, gpx.emptySegments, 0, warnings);
    }

    public static GeoConversionReport convertGpxToCsv(Path source, Path target) throws IOException {
        ParsedGpx gpx = parseGpx(source);
        String fileName = fileNameOf(source);
        List<String> warnings = new ArrayList<>();
        Set<String> dropped = new LinkedHashSet<>();

        if (!gpx.metadata.isEmpty()) {
            dropped.add("metadata");
        }

        int rows = 0;
        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            writer.write(String.join(",", GPX_CSV_HEADERS));
            writer.write('\n');

            for (Map<String, Object> wpt : gpx.waypoints) {
                writeGpxCsvRow(writer, "waypoint", str(wpt.get("name")), wpt, "", "", "");
                collectGpxDropped(wpt, dropped);
                rows++;
            }

            for (Map<String, Object> rte : gpx.routes) {
                collectRouteOrTrackDropped("route", rte, dropped);
                String rteName = str(rte.get("name"));
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> pts = (List<Map<String, Object>>) rte.get("points");
                for (Map<String, Object> pt : pts) {
                    writeGpxCsvRow(writer, "route", str(pt.get("name")), pt, "", rteName, "");
                    collectGpxDropped(pt, dropped);
                    rows++;
                }
            }

            for (Map<String, Object> trk : gpx.tracks) {
                collectRouteOrTrackDropped("track", trk, dropped);
                String trkName = str(trk.get("name"));
                String trkType = str(trk.get("type"));
                @SuppressWarnings("unchecked")
                List<List<Map<String, Object>>> segs = (List<List<Map<String, Object>>>) trk.get("segments");
                int trkPointsWritten = 0;
                for (int s = 0; s < segs.size(); s++) {
                    List<Map<String, Object>> seg = segs.get(s);
                    if (seg.isEmpty()) {
                        String msg = "GPX -> CSV skipped empty track segment #" + (s + 1)
                                + " in track '" + trkName + "' of " + fileName + ".";
                        warnings.add(msg);
                        log.warn(msg);
                        continue;
                    }
                    String segLabel = String.valueOf(s + 1);
                    for (Map<String, Object> pt : seg) {
                        String ptName = !str(pt.get("name")).isEmpty() ? str(pt.get("name")) : trkName;
                        writeGpxCsvRow(writer, "track", ptName, pt, segLabel, "", trkType);
                        collectGpxDropped(pt, dropped);
                        rows++;
                        trkPointsWritten++;
                    }
                }
                if (trkPointsWritten == 0) {
                    Map<String, Object> placeholder = new LinkedHashMap<>();
                    if (trk.containsKey("desc")) placeholder.put("desc", trk.get("desc"));
                    String segLabel = segs.isEmpty() ? "" : "1";
                    writeGpxCsvRow(writer, "track", trkName, placeholder, segLabel, "", trkType);
                    rows++;
                    String msg = "GPX -> CSV track '" + trkName + "' in " + fileName
                            + " has no coordinate points; emitted placeholder row with blank coordinates.";
                    warnings.add(msg);
                    log.warn(msg);
                }
            }
        }

        if (rows == 0) {
            throw new ConversionException("NO_GEO_COORDINATES: GPX file '" + fileName
                    + "' contains no coordinate points for CSV export.");
        }
        if (!dropped.isEmpty()) {
            String msg = "GPX -> CSV omitted non-column elements/extensions from " + fileName
                    + ": " + String.join(", ", dropped);
            warnings.add(msg);
            log.warn(msg);
        }
        return new GeoConversionReport(rows, gpx.totalPoints, gpx.emptySegments, 0, warnings);
    }

    public static String extractGpxPlainTextSample(Path source, int maxBytes) throws IOException {
        ParsedGpx gpx = parseGpx(source);
        StringBuilder sb = new StringBuilder();
        appendText(sb, str(gpx.metadata.get("name")), maxBytes);
        appendText(sb, str(gpx.metadata.get("desc")), maxBytes);
        for (Map<String, Object> w : gpx.waypoints) {
            appendText(sb, str(w.get("name")), maxBytes);
            appendText(sb, str(w.get("desc")), maxBytes);
        }
        for (Map<String, Object> r : gpx.routes) appendText(sb, str(r.get("name")), maxBytes);
        for (Map<String, Object> t : gpx.tracks) appendText(sb, str(t.get("name")), maxBytes);
        return sb.toString().trim();
    }

    // ──────────────────────────────────────────────────────────────
    // KML CONVERSIONS
    // ──────────────────────────────────────────────────────────────

    public static GeoConversionReport convertKmlToGeoJson(Path source, Path target, ObjectMapper mapper) throws IOException {
        ParsedKml kml = parseKml(source);
        String fileName = fileNameOf(source);
        List<String> warnings = new ArrayList<>();
        List<Map<String, Object>> features = new ArrayList<>();
        int noGeomCount = 0;

        for (KmlPlacemark pm : kml.flatPlacemarks) {
            if (pm.geometry == null) {
                noGeomCount++;
                String msg = "KML -> GeoJSON Placemark '" + pm.name + "' in "
                        + fileName + " has no geometry (preserved with null geometry).";
                warnings.add(msg);
                log.warn(msg);
            }
            Map<String, Object> props = new LinkedHashMap<>();
            if (!pm.name.isEmpty()) props.put("name", pm.name);
            if (!pm.description.isEmpty()) props.put("description", pm.description);
            if (!pm.folderPath.isEmpty()) {
                props.put("folder_path", pm.folderPath);
                int lastSlash = pm.folderPath.lastIndexOf('/');
                props.put("folder", lastSlash >= 0 ? pm.folderPath.substring(lastSlash + 1).trim() : pm.folderPath);
            }
            if (!pm.styleUrl.isEmpty()) props.put("styleUrl", pm.styleUrl);
            if (pm.timestamp != null) props.put("timestamp", pm.timestamp);
            if (pm.timespan != null) props.put("timespan", pm.timespan);
            if (!pm.extendedData.isEmpty()) props.put("extended_data", pm.extendedData);

            features.add(geoFeature(pm.geometry, props));
        }

        if (features.isEmpty()) {
            throw new ConversionException("NO_GEO_COORDINATES: No placemarks found in '" + fileName + "'.");
        }

        Map<String, Object> metadata = buildKmlMetadata(kml);
        Map<String, Object> fc = new LinkedHashMap<>();
        fc.put("type", "FeatureCollection");
        if (!metadata.isEmpty()) fc.put("metadata", metadata);
        fc.put("features", features);
        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            mapper.writeValue(writer, fc);
        }
        return new GeoConversionReport(features.size(), kml.totalPoints, 0, noGeomCount, warnings);
    }

    public static GeoConversionReport convertKmlToJson(Path source, Path target, ObjectMapper mapper) throws IOException {
        ParsedKml kml = parseKml(source);
        String fileName = fileNameOf(source);
        List<String> warnings = new ArrayList<>();
        int noGeomCount = 0;

        List<Map<String, Object>> allPlacemarks = new ArrayList<>(kml.flatPlacemarks.size());
        for (KmlPlacemark pm : kml.flatPlacemarks) {
            if (pm.geometry == null) {
                noGeomCount++;
                String msg = "KML -> JSON Placemark '" + pm.name + "' in "
                        + fileName + " has no geometry (preserved with null geometry).";
                warnings.add(msg);
                log.warn(msg);
            }
            allPlacemarks.add(pm.toJsonMap());
        }

        Map<String, Object> out = new LinkedHashMap<>();
        Map<String, Object> metadata = buildKmlMetadata(kml);
        if (!metadata.isEmpty()) out.put("metadata", metadata);
        if (!allPlacemarks.isEmpty()) out.put("placemarks", allPlacemarks);
        if (!kml.rootFolders.isEmpty()) out.put("folders", kml.rootFolders);

        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            mapper.writeValue(writer, out);
        }
        return new GeoConversionReport(kml.flatPlacemarks.size(), kml.totalPoints, 0, noGeomCount, warnings);
    }

    public static GeoConversionReport convertKmlToCsv(Path source, Path target) throws IOException {
        return convertKmlToCsv(source, target, new ObjectMapper());
    }

    public static GeoConversionReport convertKmlToCsv(Path source, Path target, ObjectMapper mapper) throws IOException {
        ParsedKml kml = parseKml(source);
        String fileName = fileNameOf(source);
        List<String> warnings = new ArrayList<>();
        Set<String> droppedMeta = new LinkedHashSet<>();
        int skippedNoGeom = 0;
        int droppedHoles = 0;
        int rows = 0;

        if (!kml.documentName.isEmpty()) droppedMeta.add("Document.name");
        if (!kml.documentDescription.isEmpty()) droppedMeta.add("Document.description");

        for (String styleId : kml.styles.keySet()) {
            String msg = "KML -> CSV omitted Style definition '" + styleId + "' from " + fileName + ".";
            warnings.add(msg);
            log.warn(msg);
        }
        for (String smId : kml.styleMaps.keySet()) {
            String msg = "KML -> CSV omitted StyleMap definition '" + smId + "' from " + fileName + ".";
            warnings.add(msg);
            log.warn(msg);
        }

        try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
            writer.write(String.join(",", KML_CSV_HEADERS));
            writer.write('\n');

            for (KmlPlacemark pm : kml.flatPlacemarks) {
                if (pm.geometry == null) {
                    skippedNoGeom++;
                    String msg = "KML -> CSV Placemark '" + pm.name + "' in "
                            + fileName + " has no geometry (exported with blank coordinates).";
                    warnings.add(msg);
                    log.warn(msg);
                }

                String geomType = pm.geometry != null ? String.valueOf(pm.geometry.getOrDefault("type", "Unknown")) : "";
                String lonStr = "";
                String latStr = "";
                if ("Point".equals(geomType) && pm.geometry.get("coordinates") instanceof List<?> pt && pt.size() >= 2) {
                    lonStr = formatNum(pt.get(0));
                    latStr = formatNum(pt.get(1));
                }
                String coordStr = pm.geometry != null ? formatKmlGeometryForCsv(pm.geometry) : "";
                String holesStr = pm.geometry != null ? formatKmlHolesForCsv(pm.geometry) : "";
                String tsBegin = pm.timespan != null ? str(pm.timespan.get("begin")) : "";
                String tsEnd = pm.timespan != null ? str(pm.timespan.get("end")) : "";
                String extJson = !pm.extendedData.isEmpty() ? COMPACT_JSON_MAPPER.writeValueAsString(pm.extendedData) : "";

                String[] row = {
                        geomType, pm.name, lonStr, latStr, coordStr, holesStr, pm.description, pm.folderPath,
                        str(pm.timestamp), tsBegin, tsEnd, pm.styleUrl, extJson
                };
                for (int i = 0; i < row.length; i++) {
                    if (i > 0) writer.write(',');
                    writer.write(escapeCsvCell(row[i]));
                }
                writer.write('\n');
                rows++;
            }
        }

        if (rows == 0) {
            throw new ConversionException("NO_GEO_COORDINATES: No placemarks with valid geometry found in '" + fileName + "' for CSV export.");
        }
        if (!droppedMeta.isEmpty()) {
            String msg = "KML -> CSV omitted non-column elements from " + fileName
                    + ": " + String.join(", ", droppedMeta);
            warnings.add(msg);
            log.warn(msg);
        }
        return new GeoConversionReport(rows, kml.totalPoints, droppedHoles, skippedNoGeom, warnings);
    }

    private static Map<String, Object> buildKmlMetadata(ParsedKml kml) {
        Map<String, Object> metadata = new LinkedHashMap<>();
        if (!kml.documentName.isEmpty()) metadata.put("name", kml.documentName);
        if (!kml.documentDescription.isEmpty()) metadata.put("description", kml.documentDescription);
        if (!kml.styles.isEmpty()) metadata.put("styles", kml.styles);
        if (!kml.styleMaps.isEmpty()) metadata.put("style_maps", kml.styleMaps);
        return metadata;
    }

    public static String extractKmlPlainTextSample(Path source, int maxBytes) throws IOException {
        ParsedKml kml = parseKml(source);
        StringBuilder sb = new StringBuilder();
        appendText(sb, kml.documentName, maxBytes);
        appendText(sb, kml.documentDescription, maxBytes);
        for (KmlPlacemark pm : kml.flatPlacemarks) {
            appendText(sb, pm.name, maxBytes);
            appendText(sb, pm.description, maxBytes);
        }
        return sb.toString().trim();
    }

    // ──────────────────────────────────────────────────────────────
    // INTERNAL PARSERS
    // ──────────────────────────────────────────────────────────────

    private static final class ParsedGpx {
        String version = "";
        String creator = "";
        final Map<String, Object> metadata = new LinkedHashMap<>();
        final List<Map<String, Object>> waypoints = new ArrayList<>();
        final List<Map<String, Object>> routes = new ArrayList<>();
        final List<Map<String, Object>> tracks = new ArrayList<>();
        int totalPoints = 0;
        int emptySegments = 0;
    }

    private static ParsedGpx parseGpx(Path source) throws IOException {
        String fileName = fileNameOf(source);
        Document doc = parseXmlSecure(source, "GPX");
        Element root = doc.getDocumentElement();
        String rootName = localName(root);
        if (!"gpx".equalsIgnoreCase(rootName)) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Invalid GPX file '" + fileName
                    + "': root element is <" + rootName + "> instead of <gpx>.");
        }

        ParsedGpx gpx = new ParsedGpx();
        gpx.version = root.getAttribute("version");
        gpx.creator = root.getAttribute("creator");

        for (Element child : childElements(root)) {
            String tag = localName(child).toLowerCase(Locale.ROOT);
            switch (tag) {
                case "metadata" -> parseGpxMetadata(child, gpx.metadata);
                case "wpt" -> {
                    gpx.waypoints.add(parseGpxPoint(child, fileName));
                    gpx.totalPoints++;
                }
                case "rte" -> {
                    Map<String, Object> rte = new LinkedHashMap<>();
                    List<Map<String, Object>> pts = new ArrayList<>();
                    for (Element rc : childElements(child)) {
                        String rTag = localName(rc).toLowerCase(Locale.ROOT);
                        if ("rtept".equals(rTag)) {
                            pts.add(parseGpxPoint(rc, fileName));
                            gpx.totalPoints++;
                        } else if ("extensions".equals(rTag)) {
                            rte.put("extensions", parseGpxExtensionElement(rc));
                        } else {
                            String txt = rc.getTextContent().trim();
                            if (!txt.isEmpty()) rte.put(rTag, txt);
                        }
                    }
                    rte.put("points", pts);
                    gpx.routes.add(rte);
                }
                case "trk" -> {
                    Map<String, Object> trk = new LinkedHashMap<>();
                    List<List<Map<String, Object>>> segs = new ArrayList<>();
                    for (Element tc : childElements(child)) {
                        String tTag = localName(tc).toLowerCase(Locale.ROOT);
                        if ("trkseg".equals(tTag)) {
                            List<Map<String, Object>> segPts = new ArrayList<>();
                            for (Element sp : childElements(tc)) {
                                if ("trkpt".equalsIgnoreCase(localName(sp))) {
                                    segPts.add(parseGpxPoint(sp, fileName));
                                    gpx.totalPoints++;
                                }
                            }
                            if (segPts.isEmpty()) gpx.emptySegments++;
                            segs.add(segPts);
                        } else if ("extensions".equals(tTag)) {
                            trk.put("extensions", parseGpxExtensionElement(tc));
                        } else {
                            String txt = tc.getTextContent().trim();
                            if (!txt.isEmpty()) trk.put(tTag, txt);
                        }
                    }
                    trk.put("segments", segs);
                    gpx.tracks.add(trk);
                }
                default -> {}
            }
        }

        if (gpx.waypoints.isEmpty() && gpx.routes.isEmpty() && gpx.tracks.isEmpty()) {
            throw new ConversionException("NO_GEO_COORDINATES: GPX file '" + fileName
                    + "' contains no waypoints (<wpt>), routes (<rte>), or tracks (<trk>).");
        }
        return gpx;
    }

    private static void parseGpxMetadata(Element metaEl, Map<String, Object> out) {
        for (Element el : childElements(metaEl)) {
            String tag = localName(el).toLowerCase(Locale.ROOT);
            if ("bounds".equals(tag)) {
                Map<String, String> b = new LinkedHashMap<>();
                for (String attr : List.of("minlat", "minlon", "maxlat", "maxlon")) {
                    if (el.hasAttribute(attr)) b.put(attr, el.getAttribute(attr));
                }
                out.put("bounds", b);
            } else if ("author".equals(tag) || "link".equals(tag) || "extensions".equals(tag)) {
                out.put(tag, parseExtensionElement(el));
            } else {
                String txt = el.getTextContent().trim();
                if (!txt.isEmpty()) out.put(tag, txt);
            }
        }
    }

    private static Map<String, Object> parseGpxPoint(Element el, String fileName) {
        String latStr = el.getAttribute("lat").trim();
        String lonStr = el.getAttribute("lon").trim();
        if (latStr.isEmpty() || lonStr.isEmpty()) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Invalid GPX file '" + fileName
                    + "': <" + localName(el) + "> is missing lat or lon attribute.");
        }
        double lat = parseFiniteDouble(latStr, "latitude", fileName);
        double lon = parseFiniteDouble(lonStr, "longitude", fileName);
        if (lat < -90.0 || lat > 90.0 || lon < -180.0 || lon > 180.0) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Invalid GPX file '" + fileName
                    + "': coordinate out of bounds (lat=" + lat + ", lon=" + lon + ").");
        }

        Map<String, Object> pt = new LinkedHashMap<>();
        pt.put("latitude", lat);
        pt.put("longitude", lon);
        for (Element child : childElements(el)) {
            String tag = localName(child).toLowerCase(Locale.ROOT);
            if ("ele".equals(tag)) {
                String eleRaw = child.getTextContent().trim();
                if (!eleRaw.isEmpty()) {
                    pt.put("elevation", parseFiniteDouble(eleRaw, "elevation", fileName));
                }
            } else if ("extensions".equals(tag)) {
                Map<String, Object> ext = parseGpxExtensionElement(child);
                if (!ext.isEmpty()) pt.put("extensions", ext);
            } else {
                String txt = child.getTextContent().trim();
                if (!txt.isEmpty()) pt.put(tag, txt);
            }
        }
        return pt;
    }

    private static Map<String, Object> parseGpxExtensionElement(Element parent) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < parent.getAttributes().getLength(); i++) {
            Node attr = parent.getAttributes().item(i);
            map.put(attr.getNodeName(), parseScalarOrString(attr.getNodeValue()));
        }
        for (Element child : childElements(parent)) {
            String key = child.getTagName() != null && !child.getTagName().isEmpty()
                    ? child.getTagName()
                    : localName(child);
            List<Element> grandChildren = childElements(child);
            Object val = grandChildren.isEmpty()
                    ? parseScalarOrString(child.getTextContent().trim())
                    : parseGpxExtensionElement(child);
            appendExtensionValue(map, key, val);
        }
        return map;
    }

    private static Object parseScalarOrString(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        if (raw.matches("^-?(?:0|[1-9]\\d*)$")) {
            try {
                return Long.parseLong(raw);
            } catch (NumberFormatException ignored) {}
        }
        if (raw.matches("^-?(?:0|[1-9]\\d*)\\.\\d+$")) {
            try {
                double d = Double.parseDouble(raw);
                if (Double.isFinite(d)) return d;
            } catch (NumberFormatException ignored) {}
        }
        return raw;
    }

    private static void appendExtensionValue(Map<String, Object> map, String key, Object val) {
        if (map.containsKey(key)) {
            Object existing = map.get(key);
            if (existing instanceof List<?> list) {
                @SuppressWarnings("unchecked")
                List<Object> mut = (List<Object>) list;
                mut.add(val);
            } else {
                List<Object> arr = new ArrayList<>();
                arr.add(existing);
                arr.add(val);
                map.put(key, arr);
            }
        } else {
            map.put(key, val);
        }
    }

    private static Map<String, Object> parseExtensionElement(Element parent) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < parent.getAttributes().getLength(); i++) {
            Node attr = parent.getAttributes().item(i);
            map.put(attr.getNodeName(), attr.getNodeValue());
        }
        for (Element child : childElements(parent)) {
            String key = localName(child);
            List<Element> grandChildren = childElements(child);
            Object val = grandChildren.isEmpty() ? child.getTextContent().trim() : parseExtensionElement(child);
            if (map.containsKey(key)) {
                Object existing = map.get(key);
                if (existing instanceof List<?> list) {
                    @SuppressWarnings("unchecked")
                    List<Object> mut = (List<Object>) list;
                    mut.add(val);
                } else {
                    List<Object> arr = new ArrayList<>();
                    arr.add(existing);
                    arr.add(val);
                    map.put(key, arr);
                }
            } else {
                map.put(key, val);
            }
        }
        return map;
    }

    private static final class KmlPlacemark {
        String name = "";
        String description = "";
        String styleUrl = "";
        String folderPath = "";
        String timestamp = null;
        Map<String, String> timespan = null;
        final Map<String, Object> extendedData = new LinkedHashMap<>();
        Map<String, Object> geometry = null;
        int innerHoleCount = 0;

        Map<String, Object> toJsonMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            if (!name.isEmpty()) m.put("name", name);
            if (!description.isEmpty()) m.put("description", description);
            if (!folderPath.isEmpty()) m.put("folder_path", folderPath);
            if (!styleUrl.isEmpty()) m.put("styleUrl", styleUrl);
            if (timestamp != null) m.put("timestamp", timestamp);
            if (timespan != null) m.put("timespan", timespan);
            if (!extendedData.isEmpty()) m.put("extended_data", extendedData);
            m.put("geometry", geometry);
            return m;
        }
    }

    private static final class ParsedKml {
        String documentName = "";
        String documentDescription = "";
        final Map<String, Object> styles = new LinkedHashMap<>();
        final Map<String, Object> styleMaps = new LinkedHashMap<>();
        final List<Map<String, Object>> rootPlacemarks = new ArrayList<>();
        final List<Map<String, Object>> rootFolders = new ArrayList<>();
        final List<KmlPlacemark> flatPlacemarks = new ArrayList<>();
        int totalPoints = 0;
    }

    private static ParsedKml parseKml(Path source) throws IOException {
        String fileName = fileNameOf(source);
        Document doc = parseXmlSecure(source, "KML");
        Element root = doc.getDocumentElement();
        if (!"kml".equalsIgnoreCase(localName(root))) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Invalid KML file '" + fileName
                    + "': root element is <" + localName(root) + "> instead of <kml>.");
        }

        ParsedKml kml = new ParsedKml();
        for (Element child : childElements(root)) {
            String tag = localName(child).toLowerCase(Locale.ROOT);
            if ("document".equals(tag)) {
                parseKmlContainer(child, "", kml.rootPlacemarks, kml.rootFolders, kml, fileName, true);
            } else if ("folder".equals(tag)) {
                kml.rootFolders.add(parseKmlFolder(child, "", kml, fileName));
            } else if ("placemark".equals(tag)) {
                KmlPlacemark pm = parseKmlPlacemark(child, "", kml, fileName);
                kml.flatPlacemarks.add(pm);
                kml.rootPlacemarks.add(pm.toJsonMap());
            } else if ("style".equals(tag)) {
                String id = child.getAttribute("id");
                if (!id.isEmpty()) kml.styles.put(id, parseExtensionElement(child));
            } else if ("stylemap".equals(tag)) {
                String id = child.getAttribute("id");
                if (!id.isEmpty()) kml.styleMaps.put(id, parseExtensionElement(child));
            }
        }
        if (kml.flatPlacemarks.isEmpty()) {
            throw new ConversionException("NO_GEO_COORDINATES: KML file '" + fileName + "' contains no <Placemark> entries.");
        }
        return kml;
    }

    private static void parseKmlContainer(
            Element container,
            String folderPath,
            List<Map<String, Object>> placemarksOut,
            List<Map<String, Object>> foldersOut,
            ParsedKml kml,
            String fileName,
            boolean isDocument) {
        for (Element child : childElements(container)) {
            String tag = localName(child).toLowerCase(Locale.ROOT);
            switch (tag) {
                case "name" -> {
                    if (isDocument) kml.documentName = child.getTextContent().trim();
                }
                case "description" -> {
                    if (isDocument) kml.documentDescription = child.getTextContent().trim();
                }
                case "style" -> {
                    String id = child.getAttribute("id");
                    if (!id.isEmpty()) kml.styles.put(id, parseExtensionElement(child));
                }
                case "stylemap" -> {
                    String id = child.getAttribute("id");
                    if (!id.isEmpty()) kml.styleMaps.put(id, parseExtensionElement(child));
                }
                case "folder" -> foldersOut.add(parseKmlFolder(child, folderPath, kml, fileName));
                case "placemark" -> {
                    KmlPlacemark pm = parseKmlPlacemark(child, folderPath, kml, fileName);
                    kml.flatPlacemarks.add(pm);
                    placemarksOut.add(pm.toJsonMap());
                }
                default -> {}
            }
        }
    }

    private static Map<String, Object> parseKmlFolder(Element folderEl, String parentPath, ParsedKml kml, String fileName) {
        String folderName = "";
        for (Element c : childElements(folderEl)) {
            if ("name".equalsIgnoreCase(localName(c))) {
                folderName = c.getTextContent().trim();
                break;
            }
        }
        String currentPath = parentPath.isEmpty() ? folderName : (folderName.isEmpty() ? parentPath : parentPath + " / " + folderName);

        Map<String, Object> folderMap = new LinkedHashMap<>();
        folderMap.put("name", folderName);
        if (!currentPath.isEmpty()) folderMap.put("path", currentPath);
        List<Map<String, Object>> subFolders = new ArrayList<>();
        parseKmlContainer(folderEl, currentPath, new ArrayList<>(), subFolders, kml, fileName, false);
        if (!subFolders.isEmpty()) folderMap.put("folders", subFolders);
        return folderMap;
    }

    private static KmlPlacemark parseKmlPlacemark(Element pmEl, String folderPath, ParsedKml kml, String fileName) {
        KmlPlacemark pm = new KmlPlacemark();
        pm.folderPath = folderPath;
        for (Element child : childElements(pmEl)) {
            String tag = localName(child).toLowerCase(Locale.ROOT);
            switch (tag) {
                case "name" -> pm.name = child.getTextContent().trim();
                case "description" -> pm.description = child.getTextContent().trim();
                case "styleurl" -> pm.styleUrl = child.getTextContent().trim();
                case "timestamp" -> {
                    for (Element tc : childElements(child)) {
                        if ("when".equalsIgnoreCase(localName(tc))) {
                            pm.timestamp = tc.getTextContent().trim();
                        }
                    }
                }
                case "timespan" -> {
                    Map<String, String> ts = new LinkedHashMap<>();
                    for (Element tc : childElements(child)) {
                        String tTag = localName(tc).toLowerCase(Locale.ROOT);
                        if ("begin".equals(tTag) || "end".equals(tTag)) {
                            ts.put(tTag, tc.getTextContent().trim());
                        }
                    }
                    if (!ts.isEmpty()) pm.timespan = ts;
                }
                case "extendeddata" -> parseKmlExtendedData(child, pm.extendedData);
                case "point", "linestring", "polygon", "multigeometry" -> {
                    int[] holeAcc = new int[1];
                    pm.geometry = parseKmlGeometry(child, fileName, kml, holeAcc);
                    pm.innerHoleCount += holeAcc[0];
                }
                default -> {}
            }
        }
        return pm;
    }

    private static void parseKmlExtendedData(Element extEl, Map<String, Object> out) {
        for (Element child : childElements(extEl)) {
            String tag = localName(child).toLowerCase(Locale.ROOT);
            if ("data".equals(tag)) {
                String name = child.getAttribute("name");
                String val = "";
                for (Element v : childElements(child)) {
                    if ("value".equalsIgnoreCase(localName(v))) {
                        val = v.getTextContent().trim();
                    }
                }
                if (!name.isEmpty()) out.put(name, val);
            } else if ("schemadata".equals(tag)) {
                for (Element sd : childElements(child)) {
                    if ("simpledata".equalsIgnoreCase(localName(sd))) {
                        String name = sd.getAttribute("name");
                        if (!name.isEmpty()) out.put(name, sd.getTextContent().trim());
                    }
                }
            }
        }
    }

    private static Map<String, Object> parseKmlGeometry(Element geomEl, String fileName, ParsedKml kml, int[] holeAcc) {
        String tag = localName(geomEl).toLowerCase(Locale.ROOT);
        switch (tag) {
            case "point" -> {
                List<List<Double>> pts = parseKmlCoordinates(findChildText(geomEl, "coordinates"), fileName);
                if (pts.isEmpty()) return null;
                kml.totalPoints += 1;
                return Map.of("type", "Point", "coordinates", pts.get(0));
            }
            case "linestring" -> {
                List<List<Double>> pts = parseKmlCoordinates(findChildText(geomEl, "coordinates"), fileName);
                if (pts.size() < 2) return null;
                kml.totalPoints += pts.size();
                return Map.of("type", "LineString", "coordinates", pts);
            }
            case "polygon" -> {
                List<List<List<Double>>> rings = new ArrayList<>();
                for (Element c : childElements(geomEl)) {
                    String cTag = localName(c).toLowerCase(Locale.ROOT);
                    if ("outerboundaryis".equals(cTag) || "innerboundaryis".equals(cTag)) {
                        for (Element lr : childElements(c)) {
                            if ("linearring".equalsIgnoreCase(localName(lr))) {
                                List<List<Double>> ring = ensureClosedRing(
                                        parseKmlCoordinates(findChildText(lr, "coordinates"), fileName));
                                if (ring.size() >= 4) {
                                    rings.add(ring);
                                    kml.totalPoints += ring.size();
                                    if ("innerboundaryis".equals(cTag)) holeAcc[0]++;
                                }
                            }
                        }
                    }
                }
                if (rings.isEmpty()) return null;
                return Map.of("type", "Polygon", "coordinates", rings);
            }
            case "multigeometry" -> {
                List<Map<String, Object>> geoms = new ArrayList<>();
                for (Element child : childElements(geomEl)) {
                    Map<String, Object> sub = parseKmlGeometry(child, fileName, kml, holeAcc);
                    if (sub != null) geoms.add(sub);
                }
                if (geoms.isEmpty()) return null;
                return Map.of("type", "GeometryCollection", "geometries", geoms);
            }
            default -> {
                return null;
            }
        }
    }

    private static List<List<Double>> parseKmlCoordinates(String raw, String fileName) {
        List<List<Double>> out = new ArrayList<>();
        if (raw == null || raw.isBlank()) return out;
        String[] tuples = raw.trim().split("\\s+");
        for (String tuple : tuples) {
            if (tuple.isBlank()) continue;
            String[] parts = tuple.split(",");
            if (parts.length < 2) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Invalid KML file '" + fileName
                        + "': malformed coordinate tuple '" + tuple + "'.");
            }
            double lon = parseFiniteDouble(parts[0].trim(), "longitude", fileName);
            double lat = parseFiniteDouble(parts[1].trim(), "latitude", fileName);
            if (lat < -90.0 || lat > 90.0 || lon < -180.0 || lon > 180.0) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Invalid KML file '" + fileName
                        + "': coordinate out of bounds (lon=" + lon + ", lat=" + lat + ").");
            }
            if (parts.length >= 3 && !parts[2].trim().isEmpty()) {
                double alt = parseFiniteDouble(parts[2].trim(), "altitude", fileName);
                out.add(List.of(lon, lat, alt));
            } else {
                out.add(List.of(lon, lat));
            }
        }
        return out;
    }

    private static List<List<Double>> ensureClosedRing(List<List<Double>> ring) {
        if (ring.size() < 3) return ring;
        List<Double> first = ring.get(0);
        List<Double> last = ring.get(ring.size() - 1);
        if (!first.equals(last)) {
            List<List<Double>> closed = new ArrayList<>(ring);
            closed.add(first);
            return closed;
        }
        return ring;
    }

    private static String formatKmlGeometryForCsv(Map<String, Object> geom) {
        String type = str(geom.get("type"));
        if ("GeometryCollection".equals(type)) {
            return formatKmlGeometryWkt(geom);
        }
        Object coords = geom.get("coordinates");
        if ("Point".equals(type) && coords instanceof List<?> pt) {
            return formatTuple(pt);
        }
        if ("LineString".equals(type) && coords instanceof List<?> pts) {
            return formatTupleList(pts);
        }
        if ("Polygon".equals(type) && coords instanceof List<?> rings && !rings.isEmpty()) {
            // Export outer boundary ring in coordinates; inner holes go into 'holes' column
            Object outer = rings.get(0);
            if (outer instanceof List<?> ringPts) {
                return formatTupleList(ringPts);
            }
        }
        return "";
    }

    private static String formatKmlHolesForCsv(Map<String, Object> geom) {
        List<String> holes = new ArrayList<>();
        collectKmlHoles(geom, holes);
        return String.join("; ", holes);
    }

    private static void collectKmlHoles(Map<String, Object> geom, List<String> holes) {
        String type = str(geom.get("type"));
        if ("Polygon".equals(type) && geom.get("coordinates") instanceof List<?> rings && rings.size() > 1) {
            for (int i = 1; i < rings.size(); i++) {
                if (rings.get(i) instanceof List<?> ringPts) {
                    holes.add(formatTupleList(ringPts));
                }
            }
        } else if ("GeometryCollection".equals(type) && geom.get("geometries") instanceof List<?> subGeoms) {
            for (Object sub : subGeoms) {
                if (sub instanceof Map<?, ?> subMap) {
                    @SuppressWarnings("unchecked")
                    Map<String, Object> typed = (Map<String, Object>) subMap;
                    collectKmlHoles(typed, holes);
                }
            }
        }
    }

    private static String formatKmlGeometryWkt(Map<String, Object> geom) {
        String type = str(geom.get("type"));
        if ("GeometryCollection".equals(type)) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> geoms = (List<Map<String, Object>>) geom.get("geometries");
            List<String> parts = new ArrayList<>();
            if (geoms != null) {
                for (Map<String, Object> g : geoms) {
                    String wkt = formatKmlGeometryWkt(g);
                    if (!wkt.isEmpty()) parts.add(wkt);
                }
            }
            return parts.isEmpty() ? "" : "GEOMETRYCOLLECTION (" + String.join(", ", parts) + ")";
        }
        Object coords = geom.get("coordinates");
        if ("Point".equals(type) && coords instanceof List<?> pt) {
            return "POINT" + (pt.size() >= 3 ? " Z (" : " (") + formatWktCoord(pt) + ")";
        }
        if ("LineString".equals(type) && coords instanceof List<?> pts && !pts.isEmpty()) {
            boolean hasZ = pts.get(0) instanceof List<?> first && first.size() >= 3;
            return "LINESTRING" + (hasZ ? " Z (" : " (") + formatWktCoordList(pts) + ")";
        }
        if ("Polygon".equals(type) && coords instanceof List<?> rings && !rings.isEmpty()) {
            List<String> ringStrs = new ArrayList<>(rings.size());
            boolean hasZ = false;
            for (Object rObj : rings) {
                if (rObj instanceof List<?> rPts && !rPts.isEmpty()) {
                    if (!hasZ && rPts.get(0) instanceof List<?> fp && fp.size() >= 3) hasZ = true;
                    ringStrs.add("(" + formatWktCoordList(rPts) + ")");
                }
            }
            return ringStrs.isEmpty() ? "" : "POLYGON" + (hasZ ? " Z (" : " (") + String.join(", ", ringStrs) + ")";
        }
        return "";
    }

    private static String formatWktCoordList(List<?> pts) {
        List<String> out = new ArrayList<>(pts.size());
        for (Object p : pts) {
            if (p instanceof List<?> tuple) out.add(formatWktCoord(tuple));
        }
        return String.join(", ", out);
    }

    private static String formatWktCoord(List<?> pt) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < pt.size(); i++) {
            if (i > 0) sb.append(' ');
            sb.append(formatNum(pt.get(i)));
        }
        return sb.toString();
    }

    private static String formatTupleList(List<?> pts) {
        List<String> out = new ArrayList<>(pts.size());
        for (Object p : pts) {
            if (p instanceof List<?> tuple) out.add(formatTuple(tuple));
        }
        return String.join(" ", out);
    }

    private static String formatTuple(List<?> pt) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < pt.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(formatNum(pt.get(i)));
        }
        return sb.toString();
    }

    // ──────────────────────────────────────────────────────────────
    // SHARED HELPERS
    // ──────────────────────────────────────────────────────────────

    private static Document parseXmlSecure(Path source, String kind) throws IOException {
        String fileName = fileNameOf(source);
        if (Files.size(source) == 0) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Empty " + kind + " file '" + fileName + "'.");
        }
        try {
            DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
            dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
            dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            dbf.setXIncludeAware(false);
            dbf.setExpandEntityReferences(false);
            dbf.setNamespaceAware(true);
            DocumentBuilder builder = dbf.newDocumentBuilder();
            builder.setErrorHandler(null);
            try (InputStream is = Files.newInputStream(source);
                 Reader reader = stripBomReader(is)) {
                return builder.parse(new InputSource(reader));
            }
        } catch (ConversionException ce) {
            throw ce;
        } catch (Exception e) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Malformed " + kind + " XML in '"
                    + fileName + "': " + e.getMessage(), e);
        }
    }

    private static Reader stripBomReader(InputStream is) throws IOException {
        java.io.PushbackInputStream pb = new java.io.PushbackInputStream(is, 3);
        byte[] bom = new byte[3];
        int read = pb.read(bom, 0, 3);
        if (read == 3 && (bom[0] & 0xFF) == 0xEF && (bom[1] & 0xFF) == 0xBB && (bom[2] & 0xFF) == 0xBF) {
            // BOM skipped
        } else if (read > 0) {
            pb.unread(bom, 0, read);
        }
        return new InputStreamReader(pb, StandardCharsets.UTF_8);
    }

    private static double parseFiniteDouble(String raw, String field, String fileName) {
        try {
            double d = Double.parseDouble(raw);
            if (!Double.isFinite(d)) {
                throw new NumberFormatException("Non-finite value");
            }
            return d;
        } catch (NumberFormatException e) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Invalid " + field + " value '" + raw
                    + "' in '" + fileName + "'.", e);
        }
    }

    private static List<Element> childElements(Element parent) {
        List<Element> list = new ArrayList<>();
        NodeList nodes = parent.getChildNodes();
        for (int i = 0; i < nodes.getLength(); i++) {
            if (nodes.item(i) instanceof Element el) {
                list.add(el);
            }
        }
        return list;
    }

    private static String findChildText(Element parent, String localTag) {
        for (Element el : childElements(parent)) {
            if (localTag.equalsIgnoreCase(localName(el))) {
                return el.getTextContent();
            }
        }
        return "";
    }

    private static String localName(Element el) {
        return el.getLocalName() != null ? el.getLocalName() : el.getTagName();
    }

    private static Map<String, Object> geoFeature(Map<String, Object> geometry, Map<String, Object> properties) {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("type", "Feature");
        f.put("geometry", geometry);
        f.put("properties", properties);
        return f;
    }

    private static List<Double> toGeoCoord(Map<String, Object> pt) {
        double lon = ((Number) pt.get("longitude")).doubleValue();
        double lat = ((Number) pt.get("latitude")).doubleValue();
        Object ele = pt.get("elevation");
        if (ele instanceof Number n) {
            return List.of(lon, lat, n.doubleValue());
        }
        return List.of(lon, lat);
    }

    private static List<List<Double>> toGeoCoordList(List<Map<String, Object>> pts) {
        List<List<Double>> out = new ArrayList<>(pts.size());
        for (Map<String, Object> pt : pts) {
            out.add(toGeoCoord(pt));
        }
        return out;
    }

    private static Map<String, Object> buildGpxPointProps(String featureType, Map<String, Object> pt) {
        Map<String, Object> props = new LinkedHashMap<>();
        props.put("feature_type", featureType);
        copyIfPresent(pt, props, "name", "cmt", "desc", "sym", "time", "extensions");
        if (pt.get("type") != null) props.put("activity_type", pt.get("type"));
        return props;
    }

    private static void copyGpxContainerProps(Map<String, Object> src, Map<String, Object> dst) {
        copyIfPresent(src, dst, "name", "cmt", "desc", "src", "extensions");
        if (src.get("type") != null) dst.put("activity_type", src.get("type"));
    }

    private static void copyIfPresent(Map<String, Object> src, Map<String, Object> dst, String... keys) {
        for (String k : keys) {
            if (src.containsKey(k) && src.get(k) != null) {
                dst.put(k, src.get(k));
            }
        }
    }

    private static Number extractPointNumericExt(Map<String, Object> pt, String... candidateKeys) {
        Object extObj = pt.get("extensions");
        if (!(extObj instanceof Map<?, ?> ext)) return null;
        return findNumericExtension(ext, candidateKeys);
    }

    private static Number findNumericExtension(Map<?, ?> ext, String... candidateKeys) {
        for (Map.Entry<?, ?> e : ext.entrySet()) {
            String rawKey = String.valueOf(e.getKey()).toLowerCase(Locale.ROOT);
            int colon = rawKey.lastIndexOf(':');
            String k = colon >= 0 ? rawKey.substring(colon + 1) : rawKey;
            for (String cand : candidateKeys) {
                if (k.equals(cand)) {
                    Object val = e.getValue();
                    if (val instanceof Number num) return num;
                    try {
                        Object parsed = parseScalarOrString(String.valueOf(val).trim());
                        if (parsed instanceof Number n) return n;
                    } catch (Exception ignored) {}
                }
            }
            if (e.getValue() instanceof Map<?, ?> sub) {
                Number nested = findNumericExtension(sub, candidateKeys);
                if (nested != null) return nested;
            }
        }
        return null;
    }

    private static void writeGpxCsvRow(
            BufferedWriter writer,
            String type,
            String name,
            Map<String, Object> pt,
            String segment,
            String routeName,
            String trackType) throws IOException {
        Number hr = extractPointNumericExt(pt, "hr", "heartrate");
        Number cad = extractPointNumericExt(pt, "cad", "cadence");
        String[] row = {
                type,
                name,
                pt.get("latitude") != null ? formatNum(pt.get("latitude")) : "",
                pt.get("longitude") != null ? formatNum(pt.get("longitude")) : "",
                pt.get("elevation") != null ? formatNum(pt.get("elevation")) : "",
                str(pt.get("time")),
                segment,
                routeName,
                trackType,
                str(pt.get("desc")),
                str(pt.get("sym")),
                hr != null ? formatNum(hr) : "",
                cad != null ? formatNum(cad) : ""
        };
        for (int i = 0; i < row.length; i++) {
            if (i > 0) writer.write(',');
            writer.write(escapeCsvCell(row[i]));
        }
        writer.write('\n');
    }

    private static void collectGpxDropped(Map<String, Object> pt, Set<String> dropped) {
        for (Map.Entry<String, Object> entry : pt.entrySet()) {
            String k = entry.getKey();
            if ("extensions".equals(k) && entry.getValue() instanceof Map<?, ?> extMap) {
                collectDroppedGpxExtensions(extMap, dropped);
            } else if (!Set.of("latitude", "longitude", "elevation", "time", "name", "desc", "sym").contains(k)) {
                dropped.add(k);
            }
        }
    }

    private static void collectDroppedGpxExtensions(Map<?, ?> extMap, Set<String> dropped) {
        for (Map.Entry<?, ?> e : extMap.entrySet()) {
            String rawKey = String.valueOf(e.getKey());
            int colon = rawKey.lastIndexOf(':');
            String local = (colon >= 0 ? rawKey.substring(colon + 1) : rawKey).toLowerCase(Locale.ROOT);
            if (Set.of("hr", "heartrate", "cad", "cadence").contains(local)) {
                continue;
            }
            if (e.getValue() instanceof Map<?, ?> nested) {
                collectDroppedGpxExtensions(nested, dropped);
            } else {
                dropped.add(rawKey);
            }
        }
    }

    private static void collectRouteOrTrackDropped(String kind, Map<String, Object> item, Set<String> dropped) {
        Set<String> kept = "route".equals(kind)
                ? Set.of("name", "points")
                : Set.of("name", "type", "segments");
        for (String k : item.keySet()) {
            if (!kept.contains(k)) {
                dropped.add(kind + "." + k);
            }
        }
    }

    private static String emptyToNull(String s) {
        return (s == null || s.isEmpty()) ? null : s;
    }

    private static String formatNum(Object numObj) {
        if (!(numObj instanceof Number n)) return str(numObj);
        double d = n.doubleValue();
        if (d == Math.rint(d) && Math.abs(d) < 1e15) {
            return String.valueOf((long) d);
        }
        return String.valueOf(d);
    }

    private static void appendText(StringBuilder sb, String txt, int maxBytes) {
        if (txt == null || txt.isBlank() || sb.length() >= maxBytes) return;
        if (sb.length() > 0) sb.append('\n');
        sb.append(txt.trim());
    }

    private static String escapeCsvCell(String v) {
        if (v == null) return "";
        boolean needsQuotes = v.contains(",") || v.contains("\"") || v.contains("\n") || v.contains("\r");
        if (!needsQuotes) return v;
        return "\"" + v.replace("\"", "\"\"") + "\"";
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static String fileNameOf(Path p) {
        return p == null || p.getFileName() == null ? "input.xml" : p.getFileName().toString();
    }
}
