package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.engine.SemanticJsonDetector.*;
import com.code.acklet.converter.exception.ConversionException;
import com.fasterxml.jackson.core.util.DefaultIndenter;
import com.fasterxml.jackson.core.util.DefaultPrettyPrinter;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.nio.file.Path;
import java.util.*;

/**
 * Semantic JSON -> RFC 7946 GeoJSON converter backed by SemanticJsonDetector.
 */
final class GeoJsonSemanticConverter {

    private static final SemanticFieldSpec LAT_SPEC = new SemanticFieldSpec(
            "latitude",
            List.of("latitude", "lat", "lat_value", "lat_val", "latitude_degrees",
                    "lat_deg", "lat_degrees", "northing", "geo_lat", "gps_lat"),
            List.of(Set.of("latitude"), Set.of("lat", "value"), Set.of("lat", "degrees"),
                    Set.of("latitude", "degrees")),
            Set.of("geo", "geolocation", "geopoint", "location", "position", "coord", "coordinates", "point", "center"),
            Set.of("bbox", "bounds"),
            Set.of("longitude", "lon", "lng", "easting"),
            ValueShape.LAT_COORD,
            1.5
    );

    private static final SemanticFieldSpec LON_SPEC = new SemanticFieldSpec(
            "longitude",
            List.of("longitude", "lng", "lon", "long", "lng_value", "lon_value",
                    "lng_val", "lon_val", "longitude_degrees", "lon_deg", "lng_deg",
                    "lon_degrees", "lng_degrees", "easting", "geo_lon", "geo_lng", "gps_lon", "gps_lng"),
            List.of(Set.of("longitude"), Set.of("lng", "value"), Set.of("lon", "value"),
                    Set.of("longitude", "degrees"), Set.of("lng", "degrees"), Set.of("lon", "degrees")),
            Set.of("geo", "geolocation", "geopoint", "location", "position", "coord", "coordinates", "point", "center"),
            Set.of("bbox", "bounds"),
            Set.of("latitude", "lat", "northing"),
            ValueShape.LON_COORD,
            1.5
    );

    private static final SemanticFieldSpec ALT_SPEC = new SemanticFieldSpec(
            "altitude",
            List.of("altitude", "alt", "elevation", "elev", "altitude_m", "elevation_m", "height_m", "asl"),
            List.of(Set.of("altitude"), Set.of("elevation")),
            Set.of("geo", "location", "position", "coord", "coordinates", "point"),
            Set.of(),
            Set.of(),
            ValueShape.NUMBER_OR_COORD,
            0.8
    );

    private static final SemanticFieldSpec GEO_Y_CONTEXT_SPEC = new SemanticFieldSpec(
            "y",
            List.of("y", "coord_y"),
            List.of(),
            Set.of("geo", "geolocation", "geopoint", "location", "position", "coord", "coordinates", "point"),
            Set.of("bbox", "bounds"),
            Set.of(),
            ValueShape.NUMBER_OR_COORD,
            0.7
    );

    private static final SemanticFieldSpec GEO_X_CONTEXT_SPEC = new SemanticFieldSpec(
            "x",
            List.of("x", "coord_x"),
            List.of(),
            Set.of("geo", "geolocation", "geopoint", "location", "position", "coord", "coordinates", "point"),
            Set.of("bbox", "bounds"),
            Set.of(),
            ValueShape.NUMBER_OR_COORD,
            0.7
    );

    private static final Set<String> COMBINED_COORD_KEYS = Set.of(
            "coordinates", "coords", "coordinate", "position", "pos", "geo",
            "geolocation", "geo_point", "geopoint", "point", "latlng", "lat_lng",
            "lat_lon", "lonlat", "lon_lat", "lnglat", "lng_lat", "center", "centroid", "location"
    );

    private GeoJsonSemanticConverter() {}

    static void writeGeoJson(JsonNode tree, Path target, ObjectMapper jsonMapper, ConversionOptions options) throws IOException {
        if (tree == null || tree.isNull() || tree.isMissingNode()) {
            throw new ConversionException("NO_GEO_COORDINATES: No geographic coordinates found in empty JSON.");
        }

        ObjectNode outputRoot;
        String rootType = tree.path("type").asText("");
        if ("FeatureCollection".equals(rootType) && tree.has("features") && tree.get("features").isArray()) {
            ArrayNode validated = validateFeatureCollection(tree.get("features"));
            if (validated.isEmpty()) {
                throw new ConversionException("NO_GEO_COORDINATES: FeatureCollection contains no geographic features.");
            }
            outputRoot = tree.deepCopy();
            outputRoot.set("features", validated);
        } else if ("Feature".equals(rootType) && tree.has("geometry")) {
            validateGeometryNode(tree.get("geometry"), 1);
            outputRoot = jsonMapper.createObjectNode();
            outputRoot.put("type", "FeatureCollection");
            outputRoot.putArray("features").add(tree.deepCopy());
        } else if (isGeoJsonGeometry(tree)) {
            validateGeometryNode(tree, 1);
            outputRoot = jsonMapper.createObjectNode();
            outputRoot.put("type", "FeatureCollection");
            ObjectNode feat = jsonMapper.createObjectNode();
            feat.put("type", "Feature");
            feat.set("geometry", tree.deepCopy());
            feat.set("properties", jsonMapper.createObjectNode());
            outputRoot.putArray("features").add(feat);
        } else {
            DiscoveredEntities discovered = SemanticJsonDetector.discoverEntities(tree, Domain.GEOJSON);
            List<JsonNode> entities = discovered.entities();
            if (entities.isEmpty()) {
                throw new ConversionException("NO_GEO_COORDINATES: No latitude/longitude coordinates or GeoJSON geometry found in JSON.");
            }

            ArrayNode features = jsonMapper.createArrayNode();
            int idx = 0;
            for (JsonNode item : entities) {
                idx++;
                if (item == null || !item.isObject() || item.isEmpty()) {
                    if (entities.size() > 1) {
                        throw new ConversionException("NO_GEO_COORDINATES: Geographic record #" + idx + " is empty or missing coordinate fields.");
                    }
                    continue;
                }
                ObjectNode feat = buildGeoFeature(item, idx, entities.size(), jsonMapper);
                if (feat != null) {
                    features.add(feat);
                }
            }

            if (features.isEmpty()) {
                throw new ConversionException("NO_GEO_COORDINATES: No latitude/longitude coordinates or GeoJSON geometry found in JSON.");
            }
            outputRoot = jsonMapper.createObjectNode();
            outputRoot.put("type", "FeatureCollection");
            outputRoot.set("features", features);
        }

        writePrettyOrCompactJson(outputRoot, target, options);
    }

    private static ObjectNode buildGeoFeature(JsonNode item, int idx, int totalCount, ObjectMapper mapper) {
        if ("Feature".equals(item.path("type").asText("")) && item.has("geometry")) {
            validateGeometryNode(item.get("geometry"), idx);
            return item.deepCopy();
        }

        // Case 1: Explicit embedded RFC 7946 geometry / geojson object (or GeoJSON-typed sub-object)
        Map.Entry<String, JsonNode> geomEntry = findDirectOrNestedGeometry(item);
        if (geomEntry != null && isGeoJsonGeometry(geomEntry.getValue())) {
            validateGeometryNode(geomEntry.getValue(), idx);
            ObjectNode feat = mapper.createObjectNode();
            feat.put("type", "Feature");
            copyFeatureId(item, feat);
            feat.set("geometry", geomEntry.getValue().deepCopy());
            Set<String> excludedPaths = new HashSet<>(Set.of(geomEntry.getKey(), "geometry", "geojson", "type", "id"));
            feat.set("properties", pruneCoordinateFields(item, "", excludedPaths));
            return feat;
        }

        // Case 2: Semantic named lat/lon scalar fields anywhere in the entity (including nested objects)
        List<CandidateField> candidates = SemanticJsonDetector.flattenCandidates(item, Domain.GEOJSON);
        List<DetectedMatch> latMatches = SemanticJsonDetector.matchAll(candidates, LAT_SPEC);
        List<DetectedMatch> lonMatches = SemanticJsonDetector.matchAll(candidates, LON_SPEC);

        // Allow context-restricted x/y only when inside a named geo sub-object
        if (latMatches.isEmpty() || lonMatches.isEmpty()) {
            List<DetectedMatch> yMatches = SemanticJsonDetector.matchAll(candidates, GEO_Y_CONTEXT_SPEC).stream()
                    .filter(m -> !m.candidate().contextTokens().isEmpty())
                    .toList();
            List<DetectedMatch> xMatches = SemanticJsonDetector.matchAll(candidates, GEO_X_CONTEXT_SPEC).stream()
                    .filter(m -> !m.candidate().contextTokens().isEmpty())
                    .toList();
            if (latMatches.isEmpty() && !yMatches.isEmpty()) latMatches = yMatches;
            if (lonMatches.isEmpty() && !xMatches.isEmpty()) lonMatches = xMatches;
        }

        if (!latMatches.isEmpty() || !lonMatches.isEmpty()) {
            if (latMatches.isEmpty()) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Record #" + idx + " has longitude ('"
                        + lonMatches.get(0).candidate().path() + "') but is missing a corresponding latitude field.");
            }
            if (lonMatches.isEmpty()) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Record #" + idx + " has latitude ('"
                        + latMatches.get(0).candidate().path() + "') but is missing a corresponding longitude field.");
            }

            checkConflictingAxisMatches(latMatches, "latitude", idx);
            checkConflictingAxisMatches(lonMatches, "longitude", idx);

            DetectedMatch bestLat = latMatches.get(0);
            DetectedMatch bestLon = lonMatches.get(0);

            ParsedCoordinate latParsed = SemanticJsonDetector.parseCoordinateScalar(bestLat.candidate().value(), true);
            ParsedCoordinate lonParsed = SemanticJsonDetector.parseCoordinateScalar(bestLon.candidate().value(), false);

            if (!latParsed.valid()) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Invalid latitude at record #" + idx
                        + " ('" + bestLat.candidate().path() + "'): " + latParsed.errorDetail());
            }
            if (!lonParsed.valid()) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Invalid longitude at record #" + idx
                        + " ('" + bestLon.candidate().path() + "'): " + lonParsed.errorDetail());
            }

            Optional<DetectedMatch> altMatch = SemanticJsonDetector.matchBest(candidates, ALT_SPEC);
            Double alt = null;
            Set<String> consumedCoordPaths = new HashSet<>(Set.of(
                    bestLat.candidate().path(),
                    bestLon.candidate().path(),
                    "id"
            ));
            if (altMatch.isPresent()) {
                ParsedCoordinate altParsed = SemanticJsonDetector.parseCoordinateScalar(altMatch.get().candidate().value(), false);
                if (altMatch.get().candidate().value().isNumber()) {
                    alt = altMatch.get().candidate().value().asDouble();
                    consumedCoordPaths.add(altMatch.get().candidate().path());
                } else if (altParsed.valid()) {
                    alt = altParsed.value();
                    consumedCoordPaths.add(altMatch.get().candidate().path());
                }
            }

            ObjectNode feat = mapper.createObjectNode();
            feat.put("type", "Feature");
            copyFeatureId(item, feat);
            feat.set("geometry", buildPointGeometry(mapper, lonParsed.value(), latParsed.value(), alt));
            feat.set("properties", pruneCoordinateFields(item, "", consumedCoordPaths));
            return feat;
        }

        // Case 3: Combined coordinate array or coordinate string (named geo keys OR value patterns under any arbitrary key)
        List<CandidateField> allLeaves = SemanticJsonDetector.flattenAllLeaves(item);
        for (CandidateField c : allLeaves) {
            boolean explicitGeoKey = COMBINED_COORD_KEYS.contains(c.normalizedLeafKey());
            JsonNode val = c.value();
            if (val.isArray() && val.size() >= 2 && (explicitGeoKey || looksLikeDecimalCoordArray(val))) {
                double[] coords = resolveCoordinateArray(c, val, idx);
                ObjectNode feat = mapper.createObjectNode();
                feat.put("type", "Feature");
                copyFeatureId(item, feat);
                feat.set("geometry", buildPointGeometry(mapper, coords[0], coords[1], coords.length >= 3 ? coords[2] : null));
                feat.set("properties", pruneCoordinateFields(item, "", Set.of(c.path(), "id")));
                return feat;
            } else if (val.isTextual() && (explicitGeoKey || isValueGeoPattern(val.asText()))) {
                double[] coords = resolveCoordinateString(c, val.asText(), idx);
                if (coords != null) {
                    ObjectNode feat = mapper.createObjectNode();
                    feat.put("type", "Feature");
                    copyFeatureId(item, feat);
                    feat.set("geometry", buildPointGeometry(mapper, coords[0], coords[1], coords.length >= 3 ? coords[2] : null));
                    feat.set("properties", pruneCoordinateFields(item, "", Set.of(c.path(), "id")));
                    return feat;
                }
            }
        }

        // Case 4: Split single-axis directional hemisphere scalars under random keys (e.g. k1: "23.0225° N", k2: "72.5714° E")
        CandidateField hemiLatField = null;
        ParsedCoordinate hemiLatVal = null;
        CandidateField hemiLonField = null;
        ParsedCoordinate hemiLonVal = null;
        for (CandidateField c : allLeaves) {
            if (!c.value().isTextual()) continue;
            ParsedCoordinate asLat = SemanticJsonDetector.parseCoordinateScalar(c.value(), true);
            if (asLat.valid() && (asLat.hemisphere() == CoordinateHemisphere.NORTH || asLat.hemisphere() == CoordinateHemisphere.SOUTH)) {
                hemiLatField = c;
                hemiLatVal = asLat;
                continue;
            }
            ParsedCoordinate asLon = SemanticJsonDetector.parseCoordinateScalar(c.value(), false);
            if (asLon.valid() && (asLon.hemisphere() == CoordinateHemisphere.EAST || asLon.hemisphere() == CoordinateHemisphere.WEST)) {
                hemiLonField = c;
                hemiLonVal = asLon;
            }
        }
        if (hemiLatField != null && hemiLonField != null) {
            ObjectNode feat = mapper.createObjectNode();
            feat.put("type", "Feature");
            copyFeatureId(item, feat);
            feat.set("geometry", buildPointGeometry(mapper, hemiLonVal.value(), hemiLatVal.value(), null));
            feat.set("properties", pruneCoordinateFields(item, "", Set.of(hemiLatField.path(), hemiLonField.path(), "id")));
            return feat;
        }

        if (totalCount > 1) {
            throw new ConversionException("NO_GEO_COORDINATES: Record #" + idx
                    + " contains no identifiable latitude/longitude coordinates or GeoJSON geometry.");
        }
        return null;
    }

    private static void checkConflictingAxisMatches(List<DetectedMatch> matches, String axisName, int idx) {
        if (matches.size() < 2) return;
        DetectedMatch first = matches.get(0);
        DetectedMatch second = matches.get(1);
        if (Math.abs(first.confidence() - second.confidence()) <= 0.03
                && first.candidate().depth() == second.candidate().depth()) {
            ParsedCoordinate p1 = SemanticJsonDetector.parseCoordinateScalar(first.candidate().value(), "latitude".equals(axisName));
            ParsedCoordinate p2 = SemanticJsonDetector.parseCoordinateScalar(second.candidate().value(), "latitude".equals(axisName));
            if (p1.valid() && p2.valid() && Math.abs(p1.value() - p2.value()) > 0.0001) {
                throw new ConversionException("AMBIGUOUS_GEO_COORDINATES: Conflicting " + axisName + " fields at record #" + idx
                        + " ('" + first.candidate().path() + "'=" + p1.value() + " vs '" + second.candidate().path() + "'=" + p2.value() + ").");
            }
        }
    }

    private static double[] resolveCoordinateArray(CandidateField candidate, JsonNode arr, int idx) {
        if (!arr.get(0).isNumber() || !arr.get(1).isNumber()) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Coordinate array at record #" + idx
                    + " ('" + candidate.path() + "') must contain numeric values.");
        }
        double a = arr.get(0).asDouble();
        double b = arr.get(1).asDouble();
        Double alt = arr.size() >= 3 && arr.get(2).isNumber() ? arr.get(2).asDouble() : null;

        if (!Double.isFinite(a) || !Double.isFinite(b)) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Non-finite coordinate value in '" + candidate.path() + "' at record #" + idx + ".");
        }

        String norm = candidate.normalizedLeafKey();
        double lon;
        double lat;

        if (norm.equals("latlng") || norm.equals("lat_lng") || norm.equals("lat_lon")) {
            lat = a;
            lon = b;
        } else if (norm.equals("lonlat") || norm.equals("lon_lat") || norm.equals("lnglat") || norm.equals("lng_lat")) {
            lon = a;
            lat = b;
        } else {
            // Unlabeled coordinate tuple [a, b]: disambiguate via WGS84 mathematical range or reject ambiguity
            boolean aCanBeLat = Math.abs(a) <= 90.0;
            boolean bCanBeLat = Math.abs(b) <= 90.0;
            boolean aCanBeLon = Math.abs(a) <= 180.0;
            boolean bCanBeLon = Math.abs(b) <= 180.0;

            if (!aCanBeLon || !bCanBeLon || (!aCanBeLat && !bCanBeLat)) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Coordinate tuple " + List.of(a, b) + " at record #" + idx
                        + " ('" + candidate.path() + "') is outside valid WGS84 latitude [-90, 90] and longitude [-180, 180] ranges.");
            }
            if (!aCanBeLat && bCanBeLat) {
                // a in (90, 180] can ONLY be longitude; b MUST be latitude
                lon = a;
                lat = b;
            } else if (aCanBeLat && !bCanBeLat) {
                // b in (90, 180] can ONLY be longitude; a MUST be latitude
                lat = a;
                lon = b;
            } else {
                // Both values fit within [-90, 90] and no explicit GeoJSON Point wrapper or axis order key exists
                if (Math.abs(a - b) > 1e-9) {
                    throw new ConversionException("AMBIGUOUS_GEO_COORDINATES: Ambiguous coordinate order in '" + candidate.path()
                            + "' [" + a + ", " + b + "] at record #" + idx
                            + ": both values fall within [-90, 90]. Specify explicit latitude/longitude keys or use GeoJSON geometry {\"type\":\"Point\",\"coordinates\":[lon,lat]}.");
                }
                lon = a;
                lat = b;
            }
        }

        if (!isValidLatLon(lat, lon)) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Coordinate [" + lon + ", " + lat + "] at record #" + idx
                    + " ('" + candidate.path() + "') violates WGS84 bounds.");
        }
        return alt != null ? new double[]{lon, lat, alt} : new double[]{lon, lat};
    }

    private static double[] resolveCoordinateString(CandidateField candidate, String raw, int idx) {
        double[] wkt = SemanticJsonDetector.parseWktPoint(raw);
        if (wkt != null) {
            if (!isValidLatLon(wkt[1], wkt[0])) {
                throw new ConversionException("INVALID_GEO_COORDINATES: WKT coordinate out of WGS84 range at record #" + idx + ".");
            }
            return wkt;
        }
        double[] geoUri = SemanticJsonDetector.parseGeoUri(raw);
        if (geoUri != null) {
            if (!isValidLatLon(geoUri[1], geoUri[0])) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Geo URI coordinate out of WGS84 range at record #" + idx + ".");
            }
            return geoUri;
        }
        String[] parts = raw.trim().split("\\s*[,;]\\s*");
        if (parts.length != 2) return null;

        String p0 = parts[0].trim();
        String p1 = parts[1].trim();
        boolean p0ExplicitNS = p0.toUpperCase(Locale.ROOT).matches(".*[NS].*");
        boolean p0ExplicitEW = p0.toUpperCase(Locale.ROOT).matches(".*[EW].*");
        boolean p1ExplicitNS = p1.toUpperCase(Locale.ROOT).matches(".*[NS].*");
        boolean p1ExplicitEW = p1.toUpperCase(Locale.ROOT).matches(".*[EW].*");

        if (p0ExplicitNS && p1ExplicitEW) {
            ParsedCoordinate lat = SemanticJsonDetector.parseCoordinateScalar(com.fasterxml.jackson.databind.node.TextNode.valueOf(p0), true);
            ParsedCoordinate lon = SemanticJsonDetector.parseCoordinateScalar(com.fasterxml.jackson.databind.node.TextNode.valueOf(p1), false);
            if (lat.valid() && lon.valid()) return new double[]{lon.value(), lat.value()};
            throw new ConversionException("INVALID_GEO_COORDINATES: Invalid directional coordinates '" + raw + "' at record #" + idx + ".");
        }
        if (p0ExplicitEW && p1ExplicitNS) {
            ParsedCoordinate lon = SemanticJsonDetector.parseCoordinateScalar(com.fasterxml.jackson.databind.node.TextNode.valueOf(p0), false);
            ParsedCoordinate lat = SemanticJsonDetector.parseCoordinateScalar(com.fasterxml.jackson.databind.node.TextNode.valueOf(p1), true);
            if (lon.valid() && lat.valid()) return new double[]{lon.value(), lat.value()};
            throw new ConversionException("INVALID_GEO_COORDINATES: Invalid directional coordinates '" + raw + "' at record #" + idx + ".");
        }

        try {
            double v0 = Double.parseDouble(p0);
            double v1 = Double.parseDouble(p1);
            ArrayNode synth = new ArrayNode(com.fasterxml.jackson.databind.node.JsonNodeFactory.instance);
            synth.add(v0);
            synth.add(v1);
            return resolveCoordinateArray(candidate, synth, idx);
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private static boolean looksLikeDecimalCoordArray(JsonNode arr) {
        if (!arr.get(0).isNumber() || !arr.get(1).isNumber()) return false;
        double a = arr.get(0).asDouble();
        double b = arr.get(1).asDouble();
        if (!Double.isFinite(a) || !Double.isFinite(b) || Math.abs(a) > 180.0 || Math.abs(b) > 180.0) return false;
        return a != Math.floor(a) || b != Math.floor(b);
    }

    private static boolean isValueGeoPattern(String raw) {
        if (raw == null) return false;
        String s = raw.trim();
        if (s.toUpperCase(Locale.ROOT).startsWith("POINT") || s.toLowerCase(Locale.ROOT).startsWith("geo:")) return true;
        return s.matches("^([+-]?\\d+(?:\\.\\d+)?(?:\\s*(?:°|deg|degrees?)?'?\"?\\s*[NSEWnsew])?)\\s*[,;]\\s*([+-]?\\d+(?:\\.\\d+)?(?:\\s*(?:°|deg|degrees?)?'?\"?\\s*[NSEWnsew])?)$")
                && (s.matches(".*[NSEWnsew°].*") || s.matches(".*\\d+\\.\\d+.*"));
    }

    private static Map.Entry<String, JsonNode> findDirectOrNestedGeometry(JsonNode item) {
        Iterator<Map.Entry<String, JsonNode>> fields = item.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> e = fields.next();
            String norm = SemanticJsonDetector.normalizeKey(e.getKey());
            if ((("geometry".equals(norm) || "geojson".equals(norm)) && e.getValue().isObject())
                    || isGeoJsonGeometry(e.getValue())) {
                return e;
            }
        }
        return null;
    }

    private static ArrayNode validateFeatureCollection(JsonNode features) {
        ArrayNode out = new ArrayNode(com.fasterxml.jackson.databind.node.JsonNodeFactory.instance);
        for (int i = 0; i < features.size(); i++) {
            JsonNode feat = features.get(i);
            if (feat == null || !feat.isObject() || !feat.has("geometry")) {
                throw new ConversionException("INVALID_GEO_COORDINATES: GeoJSON Feature #" + (i + 1) + " is missing a geometry object.");
            }
            validateGeometryNode(feat.get("geometry"), i + 1);
            out.add(feat.deepCopy());
        }
        return out;
    }

    private static void validateGeometryNode(JsonNode geom, int recordIdx) {
        if (geom == null || geom.isNull()) return; // RFC 7946 allows null geometry on Feature
        if (!geom.isObject()) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Geometry at record #" + recordIdx + " must be an object.");
        }
        String type = geom.path("type").asText("");
        if ("GeometryCollection".equals(type)) {
            JsonNode geoms = geom.get("geometries");
            if (geoms == null || !geoms.isArray() || geoms.isEmpty()) {
                throw new ConversionException("INVALID_GEO_COORDINATES: Empty GeometryCollection at record #" + recordIdx + ".");
            }
            for (JsonNode child : geoms) validateGeometryNode(child, recordIdx);
            return;
        }
        if (!Set.of("Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon").contains(type)) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Unsupported GeoJSON geometry type '" + type + "' at record #" + recordIdx + ".");
        }
        JsonNode coords = geom.get("coordinates");
        if (coords == null || !coords.isArray() || coords.isEmpty()) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Geometry coordinates are missing or empty at record #" + recordIdx + ".");
        }
        validateCoordinatePositionsRecursive(coords, recordIdx);
    }

    private static void validateCoordinatePositionsRecursive(JsonNode node, int recordIdx) {
        if (!node.isArray() || node.isEmpty()) {
            throw new ConversionException("INVALID_GEO_COORDINATES: Empty coordinate array at record #" + recordIdx + ".");
        }
        if (node.get(0).isNumber()) {
            if (node.size() < 2 || !node.get(1).isNumber()) {
                throw new ConversionException("INVALID_GEO_COORDINATES: GeoJSON position must contain numeric [longitude, latitude] at record #" + recordIdx + ".");
            }
            double lon = node.get(0).asDouble();
            double lat = node.get(1).asDouble();
            if (!isValidLatLon(lat, lon)) {
                throw new ConversionException("INVALID_GEO_COORDINATES: GeoJSON position [" + lon + ", " + lat
                        + "] is outside WGS84 bounds at record #" + recordIdx + ".");
            }
            return;
        }
        for (JsonNode child : node) {
            validateCoordinatePositionsRecursive(child, recordIdx);
        }
    }

    private static ObjectNode pruneCoordinateFields(JsonNode node, String prefix, Set<String> excludedPaths) {
        ObjectNode props = ((ObjectNode) node).objectNode();
        Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> e = fields.next();
            String key = e.getKey();
            String path = prefix.isEmpty() ? key : prefix + "." + key;
            if (excludedPaths.contains(path) || (prefix.isEmpty() && excludedPaths.contains(key))) {
                continue;
            }
            JsonNode val = e.getValue();
            if (val != null && val.isObject()) {
                ObjectNode prunedChild = pruneCoordinateFields(val, path, excludedPaths);
                if (!prunedChild.isEmpty()) {
                    props.set(key, prunedChild);
                }
            } else if (val != null) {
                props.set(key, val.deepCopy());
            }
        }
        return props;
    }

    private static ObjectNode buildPointGeometry(ObjectMapper mapper, double lon, double lat, Double alt) {
        ObjectNode geom = mapper.createObjectNode();
        geom.put("type", "Point");
        ArrayNode coords = geom.putArray("coordinates");
        coords.add(lon);
        coords.add(lat);
        if (alt != null && Double.isFinite(alt)) coords.add(alt);
        return geom;
    }

    private static boolean isGeoJsonGeometry(JsonNode node) {
        if (node == null || !node.isObject()) return false;
        String t = node.path("type").asText("");
        if ("GeometryCollection".equals(t)) {
            return node.has("geometries") && node.get("geometries").isArray();
        }
        return Set.of("Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon").contains(t)
                && node.has("coordinates") && node.get("coordinates").isArray();
    }

    private static boolean isValidLatLon(double lat, double lon) {
        return Double.isFinite(lat) && Double.isFinite(lon)
                && lat >= -90.0 && lat <= 90.0
                && lon >= -180.0 && lon <= 180.0;
    }

    private static void copyFeatureId(JsonNode item, ObjectNode feat) {
        JsonNode idNode = item.get("id");
        if (idNode == null) idNode = item.get("feature_id");
        if (idNode != null && (idNode.isTextual() || idNode.isNumber())) {
            feat.set("id", idNode.deepCopy());
        }
    }

    private static void writePrettyOrCompactJson(JsonNode root, Path target, ConversionOptions options) throws IOException {
        if (options != null && "compact".equalsIgnoreCase(options.getIndentation())) {
            new ObjectMapper().writeValue(target.toFile(), root);
            return;
        }
        int spaces = (options != null && "4".equals(options.getIndentation())) ? 4 : 2;
        ObjectMapper pretty = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);
        if (spaces == 4) {
            DefaultPrettyPrinter printer = new DefaultPrettyPrinter();
            printer.indentArraysWith(DefaultIndenter.SYSTEM_LINEFEED_INSTANCE);
            printer.indentObjectsWith(new DefaultIndenter("    ", "\n"));
            pretty.writer(printer).writeValue(target.toFile(), root);
        } else {
            pretty.writeValue(target.toFile(), root);
        }
    }
}
