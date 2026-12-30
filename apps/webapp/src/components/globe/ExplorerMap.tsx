import { useEffect, useRef, type MutableRefObject } from 'react';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { feature as topoFeature } from 'topojson-client';
import worldData from '../../assets/countries-110m.json';
import {
  computePlaceVisWeights,
  genreColorExpression,
  groupMapPlaces,
  type ExplorerPoint,
  type LatLon,
  type MapBounds
} from '../../lib/globeExplorer';
import { isLowPowerDevice } from '../../lib/deviceProfile';
import {
  angularDistanceDeg,
  buildNightBandsGeoJSON,
  buildNightCityLightsGeoJSON,
  greatCircleArc
} from '../../lib/solarTerminator';

// Geographic places remain visible at every scale. Co-located streams open
// together in the place list; map selection never starts playback.

export type ExplorerArea = { ids: string[]; bounds: MapBounds; center: LatLon; zoom: number };

export type ExplorerFlight = { center: LatLon; zoom: number; key: number; arc?: boolean };

type ExplorerMapProps = {
  points: ExplorerPoint[];
  personalPoints?: ExplorerPoint[];
  personal?: boolean;
  selectedId: string | null;
  placeId: string | null;
  activeId: string | null;
  // A new `key` starts a camera move; the same key never replays it.
  flight: ExplorerFlight | null;
  onReady?: () => void;
  onPick: (id: string) => void;
  onGroup: (ids: string[]) => void;
  // Fires only after the LISTENER moved the map (drag, pinch, wheel, +/−),
  // never after a programmatic flight — the list must not jump under a finger.
  onUserMove: (area: ExplorerArea) => void;
  onError?: () => void;
};

export type ExplorerMapHandle = {
  area: () => ExplorerArea | null;
  zoom: () => number;
  zoomBy: (delta: number) => void;
};

export const EXPLORER_WORLD: LatLon = { lat: 25, lon: 0 };
export const EXPLORER_WORLD_ZOOM = 0.8;
export const EXPLORER_COUNTRY_ZOOM = 3.1;

const SATELLITE_TILE_URL =
  import.meta.env.VITE_GLOBE_SATELLITE_TILE_URL ||
  'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const toCollection = (points: ExplorerPoint[]): GeoJSON.FeatureCollection<GeoJSON.Point> => ({
  type: 'FeatureCollection',
  features: points.map((point) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [point.lon, point.lat] },
    properties: { id: point.id, name: point.name || '', country: point.country || '', genre: point.genre || '' }
  }))
});

const toPlaces = (points: ExplorerPoint[]): GeoJSON.FeatureCollection<GeoJSON.Point> => ({
  type: 'FeatureCollection',
  features: computePlaceVisWeights(groupMapPlaces(points)).map((place) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [place.lon, place.lat] },
    properties: { id: place.id, count: place.count, visWeight: place.visWeight, genre: place.genre || '' }
  }))
});

let bordersCache: GeoJSON.FeatureCollection | null = null;
const borders = () => {
  if (!bordersCache) {
    const topology = worldData as unknown as { objects: { countries: unknown } };
    bordersCache = topoFeature(
      topology as Parameters<typeof topoFeature>[0],
      (topology as { objects: { countries: Parameters<typeof topoFeature>[1] } }).objects.countries
    ) as GeoJSON.FeatureCollection;
  }
  return bordersCache;
};

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// At world scale, size the globe to the map field. Retain the familiar phone
// view when it fits; short stages still get the largest safe sphere.
const worldZoomForSize = (width: number, height: number) => {
  const diameter = Math.max(1, Math.min(width, height)) * 0.82;
  const fittedZoom = Math.log2((diameter * Math.PI) / 512);
  const phoneCeiling = width <= 430 ? EXPLORER_WORLD_ZOOM : 2.6;
  return Math.max(0, Math.min(phoneCeiling, fittedZoom));
};

// Density-aware cartographic sizing: sparse/isolated stations receive a visibility
// floor (visWeight >= 3.6) so Siberia, Far East, Africa, and islands are clearly
// visible at world zoom, while dense Western Europe stays crisp via a dark ink rim.
// MapLibre requires ['zoom'] to be the OUTER interpolate expression.
const NORMAL_GLOW_RADIUS: maplibregl.ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  0, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 3.4, 3.6, 6.0, 6, 7.8, 10, 9.8],
  4, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 5.2, 3.6, 7.8, 6, 10.0, 10, 12.8],
  10, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 8.4, 3.6, 10.8, 6, 13.2, 10, 16.4]
];
const NORMAL_DOT_RADIUS: maplibregl.ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  0, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 1.55, 3.6, 2.75, 6, 3.6, 10, 4.6],
  3, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 2.35, 3.6, 3.55, 6, 4.6, 10, 5.8],
  6, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 3.4, 3.6, 4.6, 6, 5.8, 10, 7.4],
  10, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 4.6, 3.6, 5.8, 6, 7.2, 10, 9.0]
];
const NORMAL_DOT_OPACITY: maplibregl.ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  0, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 0.78, 3.6, 0.94, 6, 0.98],
  3, ['interpolate', ['linear'], ['coalesce', ['get', 'visWeight'], 2.5], 1.4, 0.88, 3.6, 0.96, 6, 0.98],
  6, 0.98
];
const NORMAL_STROKE_WIDTH: maplibregl.ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  0, 0.55,
  4, 0.8,
  8, 1.0
];
const NORMAL_STROKE_COLOR: maplibregl.ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  0, '#101d19',
  6, '#101d19',
  7.5, '#fff6e0'
];
const NORMAL_DOT_COLOR = genreColorExpression() as maplibregl.ExpressionSpecification;
const PERSONAL_GLOW_RADIUS = 10;
const PERSONAL_DOT_RADIUS = 5.5;
const PERSONAL_DOT_COLOR = '#f5dfbd';
const PERSONAL_STROKE_COLOR = '#a5452b';

const setPersonalPointStyle = (map: maplibregl.Map, personal: boolean) => {
  map.setPaintProperty('dots-glow', 'circle-radius', personal ? PERSONAL_GLOW_RADIUS : NORMAL_GLOW_RADIUS);
  map.setPaintProperty('dots-glow', 'circle-color', personal ? PERSONAL_STROKE_COLOR : '#0d221c');
  map.setPaintProperty('dots-glow', 'circle-opacity', personal ? 0.42 : 0.46);
  map.setPaintProperty('dots', 'circle-radius', personal ? PERSONAL_DOT_RADIUS : NORMAL_DOT_RADIUS);
  map.setPaintProperty('dots', 'circle-opacity', personal ? 1 : NORMAL_DOT_OPACITY);
  map.setPaintProperty('dots', 'circle-color', personal ? PERSONAL_DOT_COLOR : NORMAL_DOT_COLOR);
  map.setPaintProperty('dots', 'circle-stroke-color', personal ? PERSONAL_STROKE_COLOR : NORMAL_STROKE_COLOR);
  map.setPaintProperty('dots', 'circle-stroke-width', personal ? 1.5 : NORMAL_STROKE_WIDTH);
};

const updateSolarLayers = (map: maplibregl.Map, points: ExplorerPoint[], now: Date) => {
  const bands = buildNightBandsGeoJSON(now);
  (map.getSource('night-twilight') as GeoJSONSource | undefined)?.setData(bands.twilight);
  (map.getSource('night-mid') as GeoJSONSource | undefined)?.setData(bands.midNight);
  (map.getSource('night-core') as GeoJSONSource | undefined)?.setData(bands.deepNight);
  (map.getSource('terminator-line') as GeoJSONSource | undefined)?.setData(bands.terminatorLine);
  (map.getSource('city-lights') as GeoJSONSource | undefined)?.setData(buildNightCityLightsGeoJSON(points, now));
};

const POLAR_CAPS: GeoJSON.FeatureCollection<GeoJSON.Polygon> = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { pole: 'north' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [-180, 84.8], [0, 84.8], [180, 84.8], [180, 90], [0, 90], [-180, 90], [-180, 84.8]
        ]]
      }
    },
    {
      type: 'Feature',
      properties: { pole: 'south' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [-180, -90], [0, -90], [180, -90], [180, -84.8], [0, -84.8], [-180, -84.8], [-180, -90]
        ]]
      }
    }
  ]
};

const buildStyle = (
  points: ExplorerPoint[],
  personalPoints: ExplorerPoint[],
  personal = false
): maplibregl.StyleSpecification => {
  const now = new Date();
  const bands = buildNightBandsGeoJSON(now);
  const cityLights = buildNightCityLightsGeoJSON(points, now);

  return {
    version: 8,
    projection: { type: 'globe' },
    sky: {
      'sky-color': '#5ca2e6',
      'sky-horizon-blend': 0.5,
      'horizon-color': '#b7dcfa',
      'horizon-fog-blend': 0.35,
      'fog-color': '#6ea8df',
      'fog-ground-blend': 0.08,
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.78, 3.5, 0.42, 6, 0]
    },
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      satellite: {
        type: 'raster',
        tiles: [SATELLITE_TILE_URL],
        tileSize: 256,
        maxzoom: 19,
        attribution: '<a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a> World Imagery · <a href="https://www.geonames.org" target="_blank" rel="noreferrer">GeoNames</a>'
      },
      'night-twilight': { type: 'geojson', data: bands.twilight },
      'night-mid': { type: 'geojson', data: bands.midNight },
      'night-core': { type: 'geojson', data: bands.deepNight },
      'polar-caps': { type: 'geojson', data: POLAR_CAPS },
      'terminator-line': { type: 'geojson', data: bands.terminatorLine },
      'city-lights': { type: 'geojson', data: cityLights },
      'flight-arc': { type: 'geojson', data: EMPTY },
      'personal-beacons': { type: 'geojson', data: toPlaces(personalPoints) },
      countries: { type: 'geojson', data: borders() },
      stations: { type: 'geojson', data: toPlaces(points) },
      selected: { type: 'geojson', data: EMPTY },
      active: { type: 'geojson', data: EMPTY },
      place: { type: 'geojson', data: EMPTY }
    },
    layers: [
      // Transparent sky: the app's own themed background shows around the planet.
      { id: 'sky', type: 'background', paint: { 'background-color': '#eadbc3', 'background-opacity': 0 } },
      {
        id: 'earth',
        type: 'raster',
        source: 'satellite',
        paint: { 'raster-saturation': -0.1, 'raster-contrast': 0.14, 'raster-brightness-max': 0.82, 'raster-fade-duration': 200 }
      },
      // Fill Esri Mercator polar gaps (>85°N / <-85°S) with soft sea/ice color so
      // the sunlit globe has no stark white hole at the North Pole.
      {
        id: 'polar-caps',
        type: 'fill',
        source: 'polar-caps',
        paint: {
          'fill-color': ['match', ['get', 'pole'], 'north', '#1d4258', '#c8d6df'],
          'fill-antialias': false
        }
      },
      // Real astronomical night hemisphere layered in three soft twilight steps.
      {
        id: 'night-twilight',
        type: 'fill',
        source: 'night-twilight',
        paint: { 'fill-color': '#0a1733', 'fill-opacity': 0.28, 'fill-antialias': false }
      },
      {
        id: 'night-mid',
        type: 'fill',
        source: 'night-mid',
        paint: { 'fill-color': '#071128', 'fill-opacity': 0.30, 'fill-antialias': false }
      },
      {
        id: 'night-core',
        type: 'fill',
        source: 'night-core',
        paint: { 'fill-color': '#040a1a', 'fill-opacity': 0.28, 'fill-antialias': false }
      },
      {
        id: 'terminator-glow',
        type: 'line',
        source: 'terminator-line',
        paint: { 'line-color': '#f2aa60', 'line-width': 10, 'line-blur': 7, 'line-opacity': 0.32 }
      },
      {
        id: 'terminator-line',
        type: 'line',
        source: 'terminator-line',
        paint: { 'line-color': '#ffe2ae', 'line-width': 1.15, 'line-opacity': 0.52 }
      },
      {
        id: 'borders',
        type: 'line',
        source: 'countries',
        paint: { 'line-color': '#ffdfad', 'line-opacity': 0.32, 'line-width': 0.6 }
      },
      // Warm golden-amber urban lights shining only on the night/twilight side.
      {
        id: 'city-lights-halo',
        type: 'circle',
        source: 'city-lights',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 0, ['*', ['get', 'weight'], 5.0], 4, ['*', ['get', 'weight'], 8.6]],
          'circle-color': '#f09628',
          'circle-blur': 1.25,
          'circle-opacity': ['*', ['get', 'intensity'], 0.30]
        }
      },
      {
        id: 'city-lights-core',
        type: 'circle',
        source: 'city-lights',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 0, ['*', ['get', 'weight'], 1.35], 4, ['*', ['get', 'weight'], 2.2]],
          'circle-color': '#ffcb66',
          'circle-blur': 0.55,
          'circle-opacity': ['*', ['get', 'intensity'], 0.52]
        }
      },
      // Luminous great-circle arc drawn during long flights between stations.
      {
        id: 'flight-arc-glow',
        type: 'line',
        source: 'flight-arc',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#f6b868', 'line-width': 5, 'line-blur': 3, 'line-opacity': 0.42 }
      },
      {
        id: 'flight-arc-line',
        type: 'line',
        source: 'flight-arc',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#fff2cf', 'line-width': 1.6, 'line-dasharray': [2, 2], 'line-opacity': 0.9 }
      },
      {
        id: 'active-halo',
        type: 'circle',
        source: 'active',
        paint: { 'circle-radius': 14, 'circle-color': '#ffd08a55', 'circle-stroke-color': '#ffe3b3', 'circle-stroke-width': 1.5, 'circle-blur': 0.2 }
      },
      {
        id: 'dots-glow',
        type: 'circle',
        source: 'stations',
        paint: {
          'circle-radius': personal ? PERSONAL_GLOW_RADIUS : NORMAL_GLOW_RADIUS,
          'circle-color': personal ? PERSONAL_STROKE_COLOR : '#0d221c',
          'circle-opacity': personal ? 0.42 : 0.46,
          'circle-blur': 0.65
        }
      },
      {
        id: 'dots',
        type: 'circle',
        source: 'stations',
        paint: {
          'circle-radius': personal ? PERSONAL_DOT_RADIUS : NORMAL_DOT_RADIUS,
          'circle-opacity': personal ? 1 : NORMAL_DOT_OPACITY,
          'circle-color': personal ? PERSONAL_DOT_COLOR : NORMAL_DOT_COLOR,
          'circle-stroke-color': personal ? PERSONAL_STROKE_COLOR : NORMAL_STROKE_COLOR,
          'circle-stroke-width': personal ? 1.5 : NORMAL_STROKE_WIDTH
        }
      },
      {
        id: 'place-ring',
        type: 'circle',
        source: 'place',
        paint: {
          'circle-radius': 15,
          'circle-color': '#fff4da',
          'circle-opacity': 0.1,
          'circle-stroke-color': '#fff4da',
          'circle-stroke-width': 1.5
        }
      },
      // Listener's personal saved finds glow warmly in both modes.
      {
        id: 'personal-beacons-aura',
        type: 'circle',
        source: 'personal-beacons',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 0, 7, 5, 11, 10, 14],
          'circle-color': '#ffd078',
          'circle-opacity': 0.38,
          'circle-blur': 0.75
        }
      },
      {
        id: 'personal-beacons-star',
        type: 'circle',
        source: 'personal-beacons',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 0, 2.8, 5, 4.4, 10, 5.8],
          'circle-color': '#fff4d1',
          'circle-stroke-color': '#d97a38',
          'circle-stroke-width': 1.5
        }
      },
      {
        id: 'active-dot',
        type: 'circle',
        source: 'active',
        paint: { 'circle-radius': 6, 'circle-color': '#fff7e4', 'circle-stroke-color': '#a5452b', 'circle-stroke-width': 3 }
      },
      { id: 'selection-halo', type: 'circle', source: 'selected', paint: { 'circle-radius': 15, 'circle-color': '#ffe1a555', 'circle-stroke-color': '#fff2cbbb', 'circle-stroke-width': 1 } },
      { id: 'selection', type: 'circle', source: 'selected', paint: { 'circle-radius': 6, 'circle-color': '#a5452b', 'circle-stroke-color': '#fff5d9', 'circle-stroke-width': 3 } },
      {
        id: 'selection-name',
        type: 'symbol',
        source: 'selected',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Open Sans Semibold'],
          'text-size': 12,
          'text-anchor': 'top',
          'text-offset': [0, 1.6],
          'text-max-width': 14,
          'text-allow-overlap': true
        },
        paint: { 'text-color': '#fff7e4', 'text-halo-color': '#324439', 'text-halo-width': 2 }
      }
    ]
  };
};

export const ExplorerMap = ({
  points,
  personalPoints = [],
  personal = false,
  selectedId,
  placeId,
  activeId,
  flight,
  onReady,
  onPick,
  onGroup,
  onUserMove,
  onError,
  handleRef
}: ExplorerMapProps & { handleRef?: MutableRefObject<ExplorerMapHandle | null> }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const pointsRef = useRef(points);
  const personalPointsRef = useRef(personalPoints);
  const callbacksRef = useRef({ onReady, onPick, onGroup, onUserMove, onError });
  const userMovedRef = useRef(false);
  const worldViewRef = useRef(false);
  const flightKeyRef = useRef<number | null>(null);
  const arcClearTimerRef = useRef<number | null>(null);
  useEffect(() => {
    callbacksRef.current = { onReady, onPick, onGroup, onUserMove, onError };
    pointsRef.current = points;
    personalPointsRef.current = personalPoints;
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host || mapRef.current) return;
    let disposed = false;
    worldViewRef.current = false;
    const map = new maplibregl.Map({
      container: host,
      style: buildStyle(pointsRef.current, personalPointsRef.current, personal),
      center: [EXPLORER_WORLD.lon, EXPLORER_WORLD.lat],
      zoom: EXPLORER_WORLD_ZOOM,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      maxPitch: 0,
      clickTolerance: 12,
      // Our own observer below decides WHEN to resize; MapLibre's built-in one
      // would still stop() a pending drag on every animation frame.
      trackResize: false,
      fadeDuration: reduceMotion() ? 0 : 200,
      pixelRatio: Math.min(window.devicePixelRatio || 1, isLowPowerDevice() ? 1 : 1.5)
    });
    mapRef.current = map;

    const area = (): ExplorerArea => {
      const b = map.getBounds();
      const bounds = { west: b.getWest(), east: b.getEast(), south: b.getSouth(), north: b.getNorth() };
      const ids = pointsRef.current.filter((p) => b.contains([p.lon, p.lat])).map((p) => p.id);
      return { ids, bounds, center: { lat: map.getCenter().lat, lon: map.getCenter().lng }, zoom: map.getZoom() };
    };
    if (handleRef) {
      handleRef.current = {
        area: () => {
          if (!readyRef.current) return null;
          map.stop();
          return area();
        },
        zoom: () => map.getZoom(),
        zoomBy: (delta) => {
          userMovedRef.current = true;
          worldViewRef.current = false;
          map.easeTo({ zoom: Math.max(map.getMinZoom(), Math.min(15, map.getZoom() + delta)), duration: reduceMotion() ? 0 : 320 });
        }
      };
    }

    // Camera state for whoever needs to wait for a flight to land (the specs
    // do: a tap during an ease interrupts it and leaves the group off-centre).
    host.dataset.camera = 'idle';
    host.dataset.moves = '0';
    let moves = 0;
    let cameraAnimating = false;
    map.on('movestart', () => {
      cameraAnimating = true;
      host.dataset.camera = 'moving';
    });
    map.on('moveend', () => {
      cameraAnimating = false;
      moves += 1;
      host.dataset.moves = String(moves);
      host.dataset.camera = 'idle';
      host.dataset.zoom = map.getZoom().toFixed(2);
    });
    map.on('load', () => {
      if (disposed) return;
      readyRef.current = true;
      (map.getSource('stations') as GeoJSONSource).setData(toPlaces(pointsRef.current));
      (map.getSource('personal-beacons') as GeoJSONSource | undefined)?.setData(toPlaces(personalPointsRef.current));
      updateSolarLayers(map, pointsRef.current, new Date());
      map.triggerRepaint();
      callbacksRef.current.onReady?.();
    });
    map.on('dragstart', () => {
      userMovedRef.current = true;
      worldViewRef.current = false;
    });
    map.on('zoomstart', (event) => {
      if ((event as { originalEvent?: unknown }).originalEvent) {
        userMovedRef.current = true;
        worldViewRef.current = false;
      }
    });
    map.on('moveend', () => {
      if (!readyRef.current || disposed || !userMovedRef.current) return;
      userMovedRef.current = false;
      callbacksRef.current.onUserMove(area());
    });
    map.on('click', (event) => {
      if (!readyRef.current) return;
      // Small visual points, generous touch targets. Rank by distance to the
      // real position instead of inflating markers or moving them apart.
      const box: [[number, number], [number, number]] = [
        [event.point.x - 22, event.point.y - 22], [event.point.x + 22, event.point.y + 22]
      ];
      const hits = map.queryRenderedFeatures(box, { layers: ['personal-beacons-star', 'dots'] });
      const distance = (hit: maplibregl.MapGeoJSONFeature) => {
        const p = map.project((hit.geometry as GeoJSON.Point).coordinates as [number, number]);
        return Math.hypot(p.x - event.point.x, p.y - event.point.y);
      };
      const seen = new Set<string>();
      const uniqueHits = hits.filter((hit) => {
        const id = String(hit.properties?.id ?? '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      const hit = uniqueHits.filter((h) => distance(h) <= 22).sort((a, b) => distance(a) - distance(b))[0];
      if (!hit) return;
      // Read the unquantized coordinate from the catalogue; rendered tile
      // geometry may have been rounded by the worker.
      const hitId = String(hit.properties.id);
      const allKnown = [...pointsRef.current, ...personalPointsRef.current];
      const anchor = pointsRef.current.find((p) => p.id === hitId) ?? allKnown.find((p) => p.id === hitId);
      if (!anchor) return;
      const ids = pointsRef.current.filter((p) => p.lat === anchor.lat && p.lon === anchor.lon).map((p) => p.id);
      if (ids.length > 1) callbacksRef.current.onGroup(ids);
      else callbacksRef.current.onPick(anchor.id);
    });
    const pointer = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const reset = () => {
      map.getCanvas().style.cursor = '';
    };
    for (const layer of ['dots', 'personal-beacons-star', 'place-ring', 'selection-halo']) {
      map.on('mouseenter', layer, pointer);
      map.on('mouseleave', layer, reset);
    }

    // Advance the real day/night line once per minute while the Globe is open.
    const solarTimer = window.setInterval(() => {
      if (disposed || !readyRef.current) return;
      updateSolarLayers(map, pointsRef.current, new Date());
    }, 60_000);

    // MapLibre globe cold-mount workaround, same as the reticle Globe: the first
    // tiles arrive but the renderer commits nothing until the camera moves.
    let kicked = false;
    const kick = () => {
      if (kicked || disposed) return;
      kicked = true;
      requestAnimationFrame(() => {
        if (disposed) return;
        const c = map.getCenter();
        map.easeTo({ center: [c.lng + 0.0001, c.lat], duration: 0 });
        map.easeTo({ center: [c.lng, c.lat], duration: 0 });
      });
    };
    const satelliteData = (event: maplibregl.MapDataEvent & { sourceId?: string }) => {
      if (event.sourceId !== 'satellite') return;
      map.triggerRepaint();
      kick();
    };
    map.on('sourcedata', satelliteData);
    let attempts = 0;
    const warm = window.setInterval(() => {
      if (disposed) return;
      map.triggerRepaint();
      attempts += 1;
      if (attempts === 4) kick();
      if (attempts >= 12) {
        window.clearInterval(warm);
        map.off('sourcedata', satelliteData);
        host.dataset.globeWarmup = 'done';
      }
    }, 250);

    // The panel above the deck animates the map's height (240ms). MapLibre's
    // resize() calls map.stop(), which also discards a drag that has begun but
    // not yet passed the click tolerance — so resizing on every animation frame
    // made a pan started right after a panel toggle silently do nothing (found
    // by the e2e spec). Resize once the size has settled, never under a finger.
    let resizeTimer: number | null = null;
    let pointerDown = false;
    let resizePending = false;
    const settleResize = () => {
      if (disposed) return;
      if (pointerDown) {
        resizePending = true;
        return;
      }
      // MapLibre resize() stops an ease. Let a requested world flight land,
      // then resize and fit its final stage instead of cancelling the turn.
      if (cameraAnimating) {
        resizePending = true;
        return;
      }
      resizePending = false;
      map.resize();
      if (worldViewRef.current) {
        map.setZoom(Math.max(map.getMinZoom(), worldZoomForSize(host.clientWidth, host.clientHeight)));
        host.dataset.zoom = map.getZoom().toFixed(2);
      }
      map.triggerRepaint();
    };
    const observer = new ResizeObserver(() => {
      if (disposed) return;
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        settleResize();
      }, 80);
    });
    observer.observe(host);
    map.on('moveend', () => {
      if (resizePending) requestAnimationFrame(settleResize);
    });
    const onPointerDown = () => {
      pointerDown = true;
    };
    const onPointerUp = () => {
      pointerDown = false;
      // Let MapLibre receive mouseup before resize() calls stop(). Otherwise
      // the final pointerup can cancel the drag and leave a spurious click.
      if (resizePending) requestAnimationFrame(settleResize);
    };
    host.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      disposed = true;
      window.clearInterval(warm);
      window.clearInterval(solarTimer);
      if (arcClearTimerRef.current !== null) window.clearTimeout(arcClearTimerRef.current);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      observer.disconnect();
      host.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      if (handleRef) handleRef.current = null;
      mapRef.current = null;
      readyRef.current = false;
      map.remove();
    };
    // Mounted once; everything else is synced by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncWhenReady = (apply: (map: maplibregl.Map) => void) => {
    const map = mapRef.current;
    if (!map) return;
    if (readyRef.current) {
      apply(map);
      return;
    }
    map.once('load', () => {
      if (mapRef.current === map) apply(map);
    });
  };

  useEffect(() => {
    syncWhenReady((map) => {
      (map.getSource('stations') as GeoJSONSource).setData(toPlaces(points));
      (map.getSource('city-lights') as GeoJSONSource | undefined)?.setData(buildNightCityLightsGeoJSON(points));
    });
  }, [points]);

  useEffect(() => {
    syncWhenReady((map) => {
      (map.getSource('personal-beacons') as GeoJSONSource | undefined)?.setData(toPlaces(personalPoints));
    });
  }, [personalPoints]);

  useEffect(() => {
    syncWhenReady((map) => {
      setPersonalPointStyle(map, personal);
    });
  }, [personal]);

  useEffect(() => {
    syncWhenReady((map) => {
      const point = selectedId ? points.find((p) => p.id === selectedId) : null;
      (map.getSource('selected') as GeoJSONSource).setData(point ? toCollection([point]) : EMPTY);
    });
  }, [points, selectedId]);

  useEffect(() => {
    syncWhenReady(map => {
      const point = placeId ? points.find(p => p.id === placeId) : null;
      (map.getSource('place') as GeoJSONSource).setData(point ? toCollection([point]) : EMPTY);
    });
  }, [points, placeId]);

  useEffect(() => {
    syncWhenReady((map) => {
      const point = activeId ? points.find((p) => p.id === activeId) : null;
      (map.getSource('active') as GeoJSONSource).setData(point ? toCollection([point]) : EMPTY);
    });
  }, [points, activeId]);

  useEffect(() => {
    if (!flight || flightKeyRef.current === flight.key) return;
    flightKeyRef.current = flight.key;
    syncWhenReady((map) => {
      userMovedRef.current = false;
      if (arcClearTimerRef.current !== null) {
        window.clearTimeout(arcClearTimerRef.current);
        arcClearTimerRef.current = null;
      }
      const isWorld = flight.center.lat === EXPLORER_WORLD.lat && flight.center.lon === EXPLORER_WORLD.lon && flight.zoom === EXPLORER_WORLD_ZOOM;
      const isCountry = flight.zoom === EXPLORER_COUNTRY_ZOOM;
      worldViewRef.current = isWorld;
      const width = hostRef.current?.clientWidth ?? 0;
      const height = hostRef.current?.clientHeight ?? 0;
      const zoom = isWorld
        ? Math.max(map.getMinZoom(), worldZoomForSize(width, height))
        : isCountry && window.matchMedia('(min-width: 1200px)').matches
          ? Math.min(2.5, worldZoomForSize(width, height) + 0.55)
          : flight.zoom;

      const currentCenter = map.getCenter();
      const from: LatLon = { lat: currentCenter.lat, lon: currentCenter.lng };
      const dist = angularDistanceDeg(from, flight.center);
      const shouldArc = !reduceMotion() && !isWorld && (Boolean(flight.arc) || dist >= 12);
      const arcSource = map.getSource('flight-arc') as GeoJSONSource | undefined;

      if (shouldArc) {
        arcSource?.setData(greatCircleArc(from, flight.center));
        const duration = Math.min(1350, Math.max(750, Math.round(dist * 10)));
        map.once('moveend', () => {
          arcClearTimerRef.current = window.setTimeout(() => {
            arcClearTimerRef.current = null;
            if (mapRef.current === map) {
              (map.getSource('flight-arc') as GeoJSONSource | undefined)?.setData(EMPTY);
            }
          }, 1800);
        });
        map.flyTo({
          center: [flight.center.lon, flight.center.lat],
          zoom,
          curve: 1.38,
          duration,
          essential: true
        });
        return;
      }

      arcSource?.setData(EMPTY);
      map.easeTo({ center: [flight.center.lon, flight.center.lat], zoom, duration: reduceMotion() ? 0 : 650 });
    });
  }, [flight]);

  return (
    <div
      className="explorer-map"
      ref={hostRef}
      data-globe-warmup="active"
      data-night-earth="true"
      data-personal-beacons={String(personalPoints.length)}
    />
  );
};
