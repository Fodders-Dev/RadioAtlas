import { GENRE_FAMILIES, type CatalogStationPoint, type GenreFamily } from '../domain/contracts';
import { resolveCountryCoords } from './geoResolver';

// Pure helpers behind the calm Globe (A4 «Журнал»): the map draws ONLY points
// with catalogue coordinates or an explicitly labelled city location. Station
// stubs built from a point are for lists and cards; playback always resolves
// the full station through the catalogue first.

export type ExplorerPoint = CatalogStationPoint & { lat: number; lon: number };

export type LatLon = { lat: number; lon: number };

export type MapBounds = { west: number; east: number; south: number; north: number };

export type PanelSize = 'normal' | 'expanded' | 'collapsed';

export const finitePoints = (items: CatalogStationPoint[]): ExplorerPoint[] =>
  items.flatMap((point) => {
    const valid = (lat?: number, lon?: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat as number) <= 90 && Math.abs(lon as number) <= 180;
    if (valid(point.lat, point.lon)) return [{ ...point, cityLocation: undefined, regionLocation: undefined } as ExplorerPoint];
    const city = point.cityLocation;
    if (city && valid(city.lat, city.lon)) return [{ ...point, lat: city.lat, lon: city.lon, regionLocation: undefined }];
    const region = point.regionLocation;
    if (region && valid(region.lat, region.lon)) return [{ ...point, lat: region.lat, lon: region.lon }];
    return [];
  });

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

// The country's own stations decide where the camera lands: their median is
// robust against one mis-filed row. A country with no located stations falls
// back to the resolver's centroid, and only then to a neutral world view.
export const countryTarget = (points: ExplorerPoint[], country: string): LatLon => {
  const local = points.filter((point) => point.country === country);
  if (local.length) {
    return { lat: median(local.map((p) => p.lat)), lon: median(local.map((p) => p.lon)) };
  }
  return resolveCountryCoords(country) || { lat: 30, lon: 10 };
};

// Longitude wrap: a viewport straddling the antimeridian reports east < west
// (or an unwrapped east beyond 180°); both reduce to a positive span.
export const pointsInBounds = (points: ExplorerPoint[], bounds: MapBounds): ExplorerPoint[] => {
  let span = bounds.east - bounds.west;
  if (span < 0) span += 360;
  return points.filter((point) => {
    if (point.lat < bounds.south || point.lat > bounds.north) return false;
    if (span >= 360) return true;
    return ((point.lon - bounds.west + 720) % 360) <= span;
  });
};

export const countryCounts = (points: ExplorerPoint[]) => {
  const counts = new Map<string, number>();
  for (const point of points) {
    if (!point.country) continue;
    counts.set(point.country, (counts.get(point.country) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

// Sources a listener already has a history with come first, then the editorial
// showcase, then the catalogue in its own order. Personal before editorial:
// PRODUCT.md ranks «my own history with this source» above any global signal.
export const orderPoints = (
  points: ExplorerPoint[],
  personalIds: Iterable<string>,
  editorialIds: Iterable<string>
): ExplorerPoint[] => {
  const personal = new Set(personalIds);
  const editorial = new Set(editorialIds);
  const rank = (point: ExplorerPoint) => (personal.has(point.id) ? 0 : editorial.has(point.id) ? 1 : 2);
  return points
    .map((point, index) => ({ point, index, rank: rank(point) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.point);
};

export const filterPoints = (
  points: ExplorerPoint[],
  query: string,
  countryLabel: (country: string) => string
): ExplorerPoint[] => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return points;
  return points.filter((point) =>
    `${point.name || ''} ${point.state || ''} ${countryLabel(point.country)} ${point.country}`
      .toLocaleLowerCase()
      .includes(needle)
  );
};

export const PANEL_DRAG_THRESHOLD_PX = 35;

// A vertical drag on the panel heading. Up always opens; down goes one step
// towards the map, and a selected source never collapses below its card.
export const nextPanelSize = (
  deltaY: number,
  current: PanelSize,
  hasSelection: boolean
): PanelSize => {
  if (Math.abs(deltaY) < PANEL_DRAG_THRESHOLD_PX) return current;
  if (deltaY < 0) return 'expanded';
  if (current === 'expanded') return 'normal';
  return hasSelection ? 'normal' : 'collapsed';
};

export const pluralForm = (count: number, locale: string): 'one' | 'few' | 'many' | 'other' => {
  try {
    const form = new Intl.PluralRules(locale).select(count);
    if (form === 'one' || form === 'few' || form === 'many') return form;
    return 'other';
  } catch {
    return 'other';
  }
};

// ---- Genre colours and display layout for coincident points ----------------

// One colour per coarse family (the API decides the family from the station's
// first recognised tag). Chosen to stay apart on the muted satellite ground and
// from the selection/on-air reds; colour is never the only cue — the legend
// and every list row carry the family's name too.
export const GENRE_COLORS: Record<GenreFamily, string> = {
  pop: '#ffb84d',
  rock: '#f06b52',
  electronic: '#4fd1f5',
  jazz: '#e89d42',
  classical: '#f3e7cf',
  chill: '#6ed4ad',
  hiphop: '#ab8cf5',
  world: '#f29f66',
  talk: '#b4c0cc'
};

// A point without a recognised tag: luminous warm pearl gold.
export const NEUTRAL_POINT_COLOR = '#f0cc8b';

export const pointColor = (genre: GenreFamily | undefined): string => (genre ? GENRE_COLORS[genre] : NEUTRAL_POINT_COLOR);

// MapLibre `match` expression on the feature's `genre` property.
export const genreColorExpression = (): unknown[] => [
  'match',
  ['get', 'genre'],
  ...GENRE_FAMILIES.flatMap((family) => [family, GENRE_COLORS[family]]),
  NEUTRAL_POINT_COLOR
];

// A place is an actual catalogue coordinate, never a screen-space offset.
// Co-located streams share a place; nearby but distinct coordinates stay distinct.
export type ExplorerPlace = ExplorerPoint & { ids: string[]; count: number };
export function groupMapPlaces(points: ExplorerPoint[]): ExplorerPlace[] {
  const places = new Map<string, ExplorerPlace>();
  for (const point of points) {
    const key = `${point.lon}:${point.lat}`;
    const place = places.get(key);
    if (place) {
      place.ids.push(point.id);
      place.count += 1;
      // A mixed place has no single genre. Filtering reveals its matching streams.
      if (place.genre !== point.genre) place.genre = undefined;
    } else places.set(key, { ...point, ids: [point.id], count: 1 });
  }
  return [...places.values()];
}

// Density-aware cartographic weight: isolated/sparse regions (Siberia, Far East,
// Africa, LatAm, islands) receive a visibility floor so single stations never
// disappear into sub-pixel specks, while dense clusters stay crisp and legible.
export type WeightedExplorerPlace = ExplorerPlace & { visWeight: number };

export function computePlaceVisWeights(places: ExplorerPlace[]): WeightedExplorerPlace[] {
  const cellCounts = new Map<string, number>();
  const cellOf = (lat: number, lon: number): [number, number] => [
    Math.floor(lat / 2),
    Math.floor(lon / 2)
  ];
  for (const place of places) {
    const [cy, cx] = cellOf(place.lat, place.lon);
    const key = `${cy}:${cx}`;
    cellCounts.set(key, (cellCounts.get(key) ?? 0) + 1);
  }
  return places.map((place) => {
    const [cy, cx] = cellOf(place.lat, place.lon);
    let crowd = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        crowd += cellCounts.get(`${cy + dy}:${cx + dx}`) ?? 0;
      }
    }
    const base = Math.min(10, 1.4 + Math.log10(Math.max(1, place.count)) * 3.4);
    let visWeight = base;
    if (crowd <= 4) visWeight = Math.max(base, 3.6);
    else if (crowd <= 12) visWeight = Math.max(base, 2.5);
    return { ...place, visWeight: Number(visWeight.toFixed(2)) };
  });
}

// Golden-angle phyllotaxis constellation spread for city zoom: single stations
// stay at their exact catalogue coordinate; multi-station hubs fan out into
// distinct, individually tappable starlight pearls connected by fine rays.
export type SpreadStationPoint = ExplorerPoint & {
  anchorLat: number;
  anchorLon: number;
  spread: boolean;
};

const GOLDEN_ANGLE_RAD = 2.39996323;

export function spreadCoLocatedPoints(
  points: ExplorerPoint[],
  options: { stepDeg?: number; maxPerHub?: number } = {}
): SpreadStationPoint[] {
  const stepDeg = options.stepDeg ?? 0.0085;
  const maxPerHub = options.maxPerHub ?? 160;
  const groups = new Map<string, ExplorerPoint[]>();
  for (const point of points) {
    const key = `${point.lon}:${point.lat}`;
    const bucket = groups.get(key);
    if (bucket) bucket.push(point);
    else groups.set(key, [point]);
  }

  const out: SpreadStationPoint[] = [];
  for (const bucket of groups.values()) {
    if (bucket.length === 1) {
      const only = bucket[0]!;
      out.push({ ...only, anchorLat: only.lat, anchorLon: only.lon, spread: false });
      continue;
    }
    const anchor = bucket[0]!;
    const cosLat = Math.max(0.25, Math.cos((anchor.lat * Math.PI) / 180));
    const shown = bucket.slice(0, maxPerHub);
    for (let i = 0; i < shown.length; i += 1) {
      const item = shown[i]!;
      const angle = i * GOLDEN_ANGLE_RAD;
      const rLat = stepDeg * Math.sqrt(i + 1);
      const rLon = rLat / cosLat;
      const nextLat = Math.max(-85, Math.min(85, anchor.lat + rLat * Math.sin(angle)));
      const nextLon = anchor.lon + rLon * Math.cos(angle);
      out.push({
        ...item,
        lat: nextLat,
        lon: nextLon,
        anchorLat: anchor.lat,
        anchorLon: anchor.lon,
        spread: true
      });
    }
  }
  return out;
}
