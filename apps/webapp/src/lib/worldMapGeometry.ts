// Lazy Natural Earth 110m cartography helper for editorial postcards and
// Musical Passport maps. Dynamically imports countries-110m.json so cold-start
// bundles stay completely untouched (lives strictly in the lazy globe-geo chunk).

export type WorldRing = ReadonlyArray<readonly [number, number]>;

let cachedRings: WorldRing[] | null = null;
let loadPromise: Promise<WorldRing[]> | null = null;

type GeoPolygon = { type: 'Polygon'; coordinates: number[][][] };
type GeoMultiPolygon = { type: 'MultiPolygon'; coordinates: number[][][][] };
type GeoFeature = { geometry?: GeoPolygon | GeoMultiPolygon | null };
type GeoCollection = { features?: GeoFeature[] };

const extractRings = (collection: GeoCollection): WorldRing[] => {
  const rings: WorldRing[] = [];
  for (const feat of collection.features ?? []) {
    const geom = feat.geometry;
    if (!geom) continue;
    const polys =
      geom.type === 'Polygon'
        ? [geom.coordinates]
        : geom.type === 'MultiPolygon'
          ? geom.coordinates
          : [];
    for (const poly of polys) {
      const outer = poly[0];
      if (!outer || outer.length < 3) continue;
      // Skip Antarctica for clean world atlas framing (-60°S to 82°N).
      const maxLat = outer.reduce((m, pt) => Math.max(m, pt[1] ?? -90), -90);
      if (maxLat < -60) continue;
      // Skip degenerate polygons that jump across the ±180° antimeridian
      // (Chukotka/Fiji slivers in 110m TopoJSON) so equirectangular fills
      // never paint horizontal wrap stripes across the entire world map.
      let crossesAntimeridian = false;
      const ring: Array<[number, number]> = [];
      let prevLon: number | null = null;
      for (const pt of outer) {
        const lon = pt[0];
        const lat = pt[1];
        if (typeof lon === 'number' && typeof lat === 'number' && Number.isFinite(lon) && Number.isFinite(lat)) {
          if (prevLon !== null && Math.abs(lon - prevLon) > 180) {
            crossesAntimeridian = true;
            break;
          }
          prevLon = lon;
          ring.push([lon, lat]);
        }
      }
      if (!crossesAntimeridian && ring.length >= 3) rings.push(ring);
    }
  }
  return rings;
};

export const peekWorldRings = (): WorldRing[] | null => cachedRings;

export const loadWorldRings = async (): Promise<WorldRing[]> => {
  if (cachedRings) return cachedRings;
  if (!loadPromise) {
    loadPromise = Promise.all([
      import('topojson-client'),
      import('../assets/countries-110m.json')
    ])
      .then(([topo, raw]) => {
        const topology = (raw.default ?? raw) as { objects: { countries: unknown } };
        const collection = topo.feature(
          topology as Parameters<typeof topo.feature>[0],
          topology.objects.countries as Parameters<typeof topo.feature>[1]
        ) as GeoCollection;
        cachedRings = extractRings(collection);
        return cachedRings;
      })
      .catch((error) => {
        loadPromise = null;
        throw error;
      });
  }
  return loadPromise;
};

export const formatCoordsLabel = (lat: number, lon: number): string => {
  const fmt = (value: number, pos: string, neg: string) => {
    const abs = Math.abs(value);
    const deg = Math.floor(abs);
    const min = Math.round((abs - deg) * 60);
    const fixedDeg = min === 60 ? deg + 1 : deg;
    const fixedMin = min === 60 ? 0 : min;
    return `${fixedDeg}°${String(fixedMin).padStart(2, '0')}'${value >= 0 ? pos : neg}`;
  };
  return `${fmt(lat, 'N', 'S')} · ${fmt(lon, 'E', 'W')}`;
};

export const buildEquirectangularSvgPath = (
  rings: ReadonlyArray<WorldRing>,
  width: number,
  height: number
): string => {
  const parts: string[] = [];
  for (const ring of rings) {
    let seg = '';
    for (let i = 0; i < ring.length; i += 1) {
      const [lon, lat] = ring[i]!;
      const x = ((lon + 180) / 360) * width;
      const clampedLat = Math.max(-60, Math.min(82, lat));
      const y = ((82 - clampedLat) / 142) * height;
      seg += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }
    if (seg) parts.push(`${seg}Z`);
  }
  return parts.join('');
};

export const drawWorldMapOnCanvas = (
  ctx: CanvasRenderingContext2D,
  rings: ReadonlyArray<WorldRing>,
  x: number,
  y: number,
  w: number,
  h: number,
  fillStyle: string,
  strokeStyle?: string
): void => {
  ctx.save();
  ctx.fillStyle = fillStyle;
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 1;
  }
  for (const ring of rings) {
    if (ring.length < 3) continue;
    ctx.beginPath();
    for (let i = 0; i < ring.length; i += 1) {
      const [lon, lat] = ring[i]!;
      const px = x + ((lon + 180) / 360) * w;
      const clampedLat = Math.max(-60, Math.min(82, lat));
      const py = y + ((82 - clampedLat) / 142) * h;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    if (strokeStyle) ctx.stroke();
  }
  ctx.restore();
};

export type LocalChartData = {
  landPath: string;
  graticulePaths: string[];
  pinX: number;
  pinY: number;
  coordsLabel: string;
};

const wrapDeltaLon = (lon: number, centerLon: number): number => {
  let d = lon - centerLon;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
};

export const buildLocalChartData = (
  rings: ReadonlyArray<WorldRing>,
  centerLat: number,
  centerLon: number,
  spanLon: number,
  width: number,
  height: number
): LocalChartData => {
  const safeLat = Math.max(-70, Math.min(76, centerLat));
  const cosLat = Math.max(0.32, Math.cos((safeLat * Math.PI) / 180));
  const effectiveSpanLon = Math.max(12, Math.min(140, spanLon));
  const pxPerLon = width / effectiveSpanLon;
  const pxPerLat = pxPerLon / cosLat;
  const spanLat = height / pxPerLat;

  const project = (lat: number, lon: number): [number, number] => [
    width / 2 + wrapDeltaLon(lon, centerLon) * pxPerLon,
    height / 2 - (lat - safeLat) * pxPerLat
  ];

  const minLat = safeLat - spanLat / 2 - 12;
  const maxLat = safeLat + spanLat / 2 + 12;
  const halfLon = effectiveSpanLon / 2 + 16;

  const parts: string[] = [];
  for (const ring of rings) {
    // Quick bbox reject so distant polygons aren't serialized.
    let inView = false;
    let prevLon: number | null = null;
    for (let i = 0; i < ring.length; i += 1) {
      const [lon, lat] = ring[i]!;
      const dLon = wrapDeltaLon(lon, centerLon);
      if (lat >= minLat && lat <= maxLat && Math.abs(dLon) <= halfLon) {
        inView = true;
      }
      if (prevLon !== null && Math.abs(wrapDeltaLon(lon, prevLon)) > 120) {
        inView = false;
        break;
      }
      prevLon = lon;
    }
    if (!inView) continue;

    let seg = '';
    for (let i = 0; i < ring.length; i += 1) {
      const [lon, lat] = ring[i]!;
      const [px, py] = project(lat, lon);
      seg += `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
    }
    if (seg) parts.push(`${seg}Z`);
  }

  // Fine degree graticule every 10° (or 15° for wide spans).
  const step = effectiveSpanLon >= 70 ? 15 : 10;
  const graticulePaths: string[] = [];
  const startLon = Math.floor((centerLon - effectiveSpanLon / 2 - step) / step) * step;
  const endLon = Math.ceil((centerLon + effectiveSpanLon / 2 + step) / step) * step;
  for (let lon = startLon; lon <= endLon; lon += step) {
    const x = width / 2 + wrapDeltaLon(lon, centerLon) * pxPerLon;
    if (x >= -1 && x <= width + 1) {
      graticulePaths.push(`M${x.toFixed(1)},0L${x.toFixed(1)},${height}`);
    }
  }
  const startLat = Math.floor((safeLat - spanLat / 2 - step) / step) * step;
  const endLat = Math.ceil((safeLat + spanLat / 2 + step) / step) * step;
  for (let lat = startLat; lat <= endLat; lat += step) {
    const y = height / 2 - (lat - safeLat) * pxPerLat;
    if (y >= -1 && y <= height + 1) {
      graticulePaths.push(`M0,${y.toFixed(1)}L${width},${y.toFixed(1)}`);
    }
  }

  const [pinX, pinY] = project(safeLat, centerLon);
  return {
    landPath: parts.join(''),
    graticulePaths,
    pinX,
    pinY,
    coordsLabel: formatCoordsLabel(safeLat, centerLon)
  };
};
