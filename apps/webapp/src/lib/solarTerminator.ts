import { geoInterpolate } from 'd3-geo';
import type { ExplorerPoint, LatLon } from './globeExplorer';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const MAX_MERCATOR_LAT = 85.0511;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const wrapLon = (lon: number): number => {
  let wrapped = ((lon + 180) % 360 + 360) % 360 - 180;
  if (wrapped === -180 && lon > 0) wrapped = 180;
  return wrapped;
};

/**
 * Astronomical subsolar point (latitude, longitude in degrees) for a given UTC Date.
 * Accuracy ~0.01°, plenty for visual day/night shading and city-light gating.
 */
export const subsolarPoint = (date: Date = new Date()): LatLon => {
  const jd = date.getTime() / 86_400_000 + 2440587.5;
  const n = jd - 2451545.0;

  // Mean longitude and mean anomaly of the Sun (degrees).
  const L = ((280.46 + 0.9856474 * n) % 360 + 360) % 360;
  const g = (((357.528 + 0.9856003 * n) % 360 + 360) % 360) * DEG;

  // Ecliptic longitude and obliquity of the ecliptic (degrees).
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const epsilon = (23.439 - 0.0000004 * n) * DEG;

  const sinDec = Math.sin(epsilon) * Math.sin(lambda);
  const dec = Math.asin(clamp(sinDec, -1, 1)) * RAD;

  // Right ascension (hours) and equation of time (minutes).
  const raRad = Math.atan2(Math.cos(epsilon) * Math.sin(lambda), Math.cos(lambda));
  const raDeg = ((raRad * RAD) % 360 + 360) % 360;
  let eotDeg = L - raDeg;
  while (eotDeg > 180) eotDeg -= 360;
  while (eotDeg < -180) eotDeg += 360;

  const utcHours =
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600 +
    date.getUTCMilliseconds() / 3_600_000;

  const lon = wrapLon((12 - utcHours) * 15 - eotDeg);
  return { lat: dec, lon };
};

export const solarElevationDeg = (lat: number, lon: number, date: Date = new Date()): number => {
  const sun = subsolarPoint(date);
  const phi = lat * DEG;
  const dec = sun.lat * DEG;
  const ha = wrapLon(lon - sun.lon) * DEG;
  const sinElev = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha);
  return Math.asin(clamp(sinElev, -1, 1)) * RAD;
};

export type SolarDayPhase = 'day' | 'dawn' | 'dusk' | 'night';

export const solarDayPhase = (lat: number, lon: number, date: Date = new Date()): SolarDayPhase => {
  const elev = solarElevationDeg(lat, lon, date);
  if (elev > 0) return 'day';
  if (elev < -6) return 'night';
  const sun = subsolarPoint(date);
  return wrapLon(lon - sun.lon) < 0 ? 'dawn' : 'dusk';
};

const terminatorLatDeg = (
  lonDeg: number,
  sunLonDeg: number,
  decDeg: number,
  elevationDeg: number
): number => {
  if (decDeg < 0) {
    return -terminatorLatDeg(lonDeg, sunLonDeg, -decDeg, elevationDeg);
  }
  const dec = decDeg * DEG;
  const ha = wrapLon(lonDeg - sunLonDeg) * DEG;
  const a = Math.sin(dec);
  const b = Math.cos(dec) * Math.cos(ha);
  const c = Math.sin(elevationDeg * DEG);
  const r = Math.hypot(a, b);
  if (r < 1e-9) {
    return c >= 0 ? MAX_MERCATOR_LAT : -MAX_MERCATOR_LAT;
  }
  const ratio = c / r;
  if (ratio >= 1) return MAX_MERCATOR_LAT;
  if (ratio <= -1) return -MAX_MERCATOR_LAT;
  return clamp((Math.asin(ratio) - Math.atan2(b, a)) * RAD, -MAX_MERCATOR_LAT, MAX_MERCATOR_LAT);
};

const effectiveSolarDec = (decDeg: number): number =>
  Math.abs(decDeg) < 0.25 ? (decDeg >= 0 ? 0.25 : -0.25) : decDeg;

const buildNightPolygon = (
  sun: LatLon,
  elevationDeg: number,
  stepDeg = 2
): GeoJSON.FeatureCollection<GeoJSON.Polygon> => {
  // Analytical RFC-7946 counter-clockwise night polygon across [-180, 180].
  // MapLibre globe fill expects CCW exterior rings split cleanly along the antimeridian;
  // d3-geo's geoCircle() emits CW rings without antimeridian splitting, which inverted
  // the night hemisphere onto the sunlit side of Earth.
  const dec = effectiveSolarDec(sun.lat);
  const curve: Array<[number, number]> = [];
  for (let lon = -180; lon <= 180; lon += stepDeg) {
    curve.push([lon, terminatorLatDeg(lon, sun.lon, dec, elevationDeg)]);
  }
  if (curve[curve.length - 1]?.[0] !== 180) {
    curve.push([180, terminatorLatDeg(180, sun.lon, dec, elevationDeg)]);
  }

  let ring: Array<[number, number]>;
  if (dec > 0) {
    // Northern summer: South Pole lies in darkness -> close along south edge, CCW.
    ring = [
      [-180, -MAX_MERCATOR_LAT],
      [180, -MAX_MERCATOR_LAT],
      ...curve.slice().reverse(),
      [-180, -MAX_MERCATOR_LAT]
    ];
  } else {
    // Northern winter: North Pole lies in darkness -> close along north edge, CCW.
    ring = [
      ...curve,
      [180, MAX_MERCATOR_LAT],
      [-180, MAX_MERCATOR_LAT],
      curve[0]!
    ];
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { elevationDeg },
        geometry: {
          type: 'Polygon',
          coordinates: [ring]
        }
      }
    ]
  };
};

export const signedPlanarArea = (ring: ReadonlyArray<readonly number[]>): number => {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1 = 0, y1 = 0] = ring[i]!;
    const [x2 = 0, y2 = 0] = ring[i + 1]!;
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
};

export const isPointInPlanarRing = (
  ring: ReadonlyArray<readonly number[]>,
  lon: number,
  lat: number
): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi = 0, yi = 0] = ring[i]!;
    const [xj = 0, yj = 0] = ring[j]!;
    const intersects = (yi > lat) !== (yj > lat) &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
};

export type NightBandsGeoJSON = {
  twilight: GeoJSON.FeatureCollection<GeoJSON.Polygon>;
  midNight: GeoJSON.FeatureCollection<GeoJSON.Polygon>;
  deepNight: GeoJSON.FeatureCollection<GeoJSON.Polygon>;
  terminatorLine: GeoJSON.FeatureCollection<GeoJSON.LineString | GeoJSON.MultiLineString>;
  subsolar: LatLon;
};

export const buildNightBandsGeoJSON = (date: Date = new Date()): NightBandsGeoJSON => {
  const sun = subsolarPoint(date);
  const dec = effectiveSolarDec(sun.lat);
  const twilight = buildNightPolygon(sun, 0, 2);
  const terminatorCoords: Array<[number, number]> = [];
  for (let lon = -180; lon <= 180; lon += 2) {
    terminatorCoords.push([lon, terminatorLatDeg(lon, sun.lon, dec, 0)]);
  }

  return {
    twilight,
    midNight: buildNightPolygon(sun, -6, 2),
    deepNight: buildNightPolygon(sun, -12, 2),
    terminatorLine: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: terminatorCoords }
        }
      ]
    },
    subsolar: sun
  };
};

// Compact curated global urban hubs [lat, lon, weight] so night Earth glows warmly
// everywhere even before station points load or in sparse catalog regions.
export const WORLD_CITY_LIGHTS: ReadonlyArray<readonly [number, number, number]> = [
  // Europe
  [51.51, -0.13, 1.0], [48.86, 2.35, 1.0], [52.52, 13.4, 0.85], [40.42, -3.7, 0.85],
  [41.9, 12.5, 0.85], [45.46, 9.19, 0.8], [52.37, 4.9, 0.8], [50.85, 4.35, 0.75],
  [48.21, 16.37, 0.75], [50.08, 14.44, 0.72], [52.23, 21.01, 0.78], [47.5, 19.04, 0.7],
  [59.33, 18.07, 0.72], [55.68, 12.57, 0.7], [59.91, 10.75, 0.68], [60.17, 24.94, 0.66],
  [53.35, -6.26, 0.68], [38.72, -9.14, 0.72], [41.39, 2.17, 0.78], [47.37, 8.54, 0.7],
  [48.14, 11.58, 0.74], [53.55, 9.99, 0.72], [37.98, 23.73, 0.72], [44.43, 26.1, 0.7],
  [50.45, 30.52, 0.82], [53.9, 27.56, 0.7], [55.76, 37.62, 1.0], [59.93, 30.36, 0.88],
  [55.79, 49.12, 0.66], [56.84, 60.6, 0.68], [54.99, 82.93, 0.68], [43.12, 131.89, 0.6],
  [41.01, 28.98, 0.96], [39.93, 32.86, 0.76], [42.7, 23.32, 0.62], [44.79, 20.45, 0.64],
  // Middle East & Africa
  [30.04, 31.24, 0.98], [31.2, 29.92, 0.72], [36.81, 10.18, 0.65], [33.57, -7.59, 0.76],
  [36.75, 3.06, 0.7], [24.71, 46.67, 0.88], [25.2, 55.27, 0.92], [25.29, 51.53, 0.72],
  [29.38, 47.98, 0.72], [33.31, 44.36, 0.8], [35.69, 51.39, 0.92], [32.09, 34.78, 0.78],
  [6.52, 3.38, 0.9], [5.6, -0.19, 0.65], [14.72, -17.47, 0.62], [9.02, 38.75, 0.68],
  [-1.29, 36.82, 0.74], [-6.79, 39.21, 0.68], [-4.33, 15.32, 0.72], [-26.2, 28.05, 0.84],
  [-33.92, 18.42, 0.74], [-25.97, 32.57, 0.56], [-18.88, 47.51, 0.54], [15.5, 32.56, 0.66],
  // Asia & Oceania
  [28.61, 77.21, 1.0], [19.08, 72.88, 0.98], [22.57, 88.36, 0.92], [12.97, 77.59, 0.9],
  [13.08, 80.27, 0.86], [17.39, 78.49, 0.82], [24.86, 67.0, 0.88], [31.55, 74.34, 0.82],
  [23.81, 90.41, 0.9], [43.24, 76.89, 0.66], [41.3, 69.24, 0.68], [40.41, 49.87, 0.66],
  [39.9, 116.41, 1.0], [31.23, 121.47, 1.0], [23.13, 113.26, 0.96], [22.54, 114.06, 0.92],
  [22.32, 114.17, 0.9], [30.57, 104.07, 0.86], [29.56, 106.55, 0.86], [30.59, 114.3, 0.82],
  [34.34, 108.94, 0.78], [45.8, 126.53, 0.74], [25.03, 121.57, 0.84], [37.57, 126.98, 0.98],
  [35.18, 129.08, 0.76], [35.68, 139.65, 1.0], [34.69, 135.5, 0.92], [35.18, 136.91, 0.78],
  [43.06, 141.35, 0.7], [33.59, 130.4, 0.74], [13.76, 100.5, 0.9], [21.03, 105.85, 0.78],
  [10.82, 106.63, 0.84], [3.14, 101.69, 0.82], [1.35, 103.82, 0.88], [-6.21, 106.85, 0.94],
  [-7.25, 112.75, 0.74], [14.6, 120.98, 0.9], [-33.87, 151.21, 0.88], [-37.81, 144.96, 0.82],
  [-27.47, 153.03, 0.72], [-31.95, 115.86, 0.68], [-36.85, 174.76, 0.7], [47.92, 106.92, 0.56],
  // North America
  [40.71, -74.01, 1.0], [42.36, -71.06, 0.84], [39.95, -75.17, 0.82], [38.91, -77.04, 0.82],
  [25.76, -80.19, 0.86], [33.75, -84.39, 0.84], [41.88, -87.63, 0.92], [42.33, -83.05, 0.76],
  [44.98, -93.27, 0.72], [32.78, -96.8, 0.88], [29.76, -95.37, 0.88], [30.27, -97.74, 0.72],
  [39.74, -104.99, 0.76], [33.45, -112.07, 0.8], [36.17, -115.14, 0.8], [34.05, -118.24, 1.0],
  [32.72, -117.16, 0.78], [37.77, -122.42, 0.9], [45.52, -122.68, 0.7], [47.61, -122.33, 0.8],
  [43.65, -79.38, 0.88], [45.5, -73.57, 0.82], [51.05, -114.07, 0.68], [49.28, -123.12, 0.76],
  [19.43, -99.13, 0.98], [20.66, -103.35, 0.76], [25.69, -100.32, 0.78], [23.11, -82.37, 0.68],
  [18.47, -69.93, 0.68], [9.93, -84.08, 0.6], [8.98, -79.52, 0.66], [21.31, -157.86, 0.64],
  // South America
  [4.71, -74.07, 0.84], [10.48, -66.9, 0.72], [-0.18, -78.47, 0.68], [-12.05, -77.04, 0.84],
  [-16.49, -68.12, 0.62], [-33.45, -70.67, 0.82], [-34.6, -58.38, 0.92], [-34.9, -56.16, 0.64],
  [-25.26, -57.58, 0.62], [-23.55, -46.63, 1.0], [-22.91, -43.17, 0.9], [-15.79, -47.88, 0.78],
  [-19.92, -43.94, 0.78], [-12.97, -38.5, 0.72], [-8.05, -34.88, 0.7], [-3.73, -38.53, 0.7],
  [-3.12, -60.02, 0.62], [-30.03, -51.22, 0.72], [-25.43, -49.27, 0.7]
];

export const buildNightCityLightsGeoJSON = (
  points: ExplorerPoint[],
  date: Date = new Date()
): GeoJSON.FeatureCollection<GeoJSON.Point> => {
  const buckets = new Map<string, { lat: number; lon: number; weight: number }>();

  const addLight = (lat: number, lon: number, weight: number) => {
    const key = `${Math.round(lat * 2)}:${Math.round(lon * 2)}`;
    const prev = buckets.get(key);
    if (!prev || weight > prev.weight) {
      buckets.set(key, { lat, lon, weight: clamp(weight, 0.35, 1) });
    }
  };

  for (const [lat, lon, weight] of WORLD_CITY_LIGHTS) {
    addLight(lat, lon, weight);
  }

  // Group radio hubs into coarser 1.5° cells and cap station-derived intensity so dense
  // European catalog clusters add subtle amber warmth instead of blowing out to white.
  const stationCounts = new Map<string, { lat: number; lon: number; count: number }>();
  for (const p of points) {
    const lat = Math.round(p.lat / 1.5) * 1.5;
    const lon = Math.round(p.lon / 1.5) * 1.5;
    const key = `${lat}:${lon}`;
    const prev = stationCounts.get(key);
    if (prev) prev.count += 1;
    else stationCounts.set(key, { lat, lon, count: 1 });
  }
  for (const hub of stationCounts.values()) {
    const weight = clamp(0.38 + Math.log2(hub.count + 1) * 0.08, 0.38, 0.7);
    addLight(hub.lat, hub.lon, weight);
  }

  const features: Array<GeoJSON.Feature<GeoJSON.Point>> = [];
  for (const light of buckets.values()) {
    const elev = solarElevationDeg(light.lat, light.lon, date);
    if (elev >= 2) continue;
    const intensity = clamp((2 - elev) / 14, 0.15, 1);
    features.push({
      type: 'Feature',
      properties: { weight: light.weight, intensity },
      geometry: { type: 'Point', coordinates: [light.lon, light.lat] }
    });
  }

  return { type: 'FeatureCollection', features };
};

export const angularDistanceDeg = (a: LatLon, b: LatLon): number => {
  const lat1 = a.lat * DEG;
  const lat2 = b.lat * DEG;
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = wrapLon(b.lon - a.lon) * DEG;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(clamp(h, 0, 1))) * RAD;
};

/**
 * Great-circle flight path split cleanly across the antimeridian so trans-Pacific
 * flights never render a horizontal wraparound artifact.
 */
export const greatCircleArc = (
  from: LatLon,
  to: LatLon,
  steps = 48
): GeoJSON.FeatureCollection<GeoJSON.LineString | GeoJSON.MultiLineString> => {
  const interpolate = geoInterpolate([from.lon, from.lat], [to.lon, to.lat]);
  const segments: Array<Array<[number, number]>> = [[]];

  for (let i = 0; i <= steps; i += 1) {
    const [rawLon, rawLat] = interpolate(i / steps);
    const pt: [number, number] = [wrapLon(rawLon), clamp(rawLat, -MAX_MERCATOR_LAT, MAX_MERCATOR_LAT)];
    const current = segments[segments.length - 1]!;
    if (current.length > 0) {
      const prev = current[current.length - 1]!;
      if (Math.abs(pt[0] - prev[0]) > 180) {
        segments.push([pt]);
        continue;
      }
    }
    current.push(pt);
  }

  const nonEmpty = segments.filter((seg) => seg.length >= 2);
  if (nonEmpty.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }

  const geometry: GeoJSON.LineString | GeoJSON.MultiLineString =
    nonEmpty.length === 1
      ? { type: 'LineString', coordinates: nonEmpty[0]! }
      : { type: 'MultiLineString', coordinates: nonEmpty };

  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry }]
  };
};
