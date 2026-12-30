import { describe, expect, it } from 'vitest';
import {
  countryCounts,
  countryTarget,
  filterPoints,
  finitePoints,
  nextPanelSize,
  orderPoints,
  pluralForm,
  pointsInBounds,
  type ExplorerPoint
} from './globeExplorer';

const point = (id: string, country: string, lat: number, lon: number, extra: Partial<ExplorerPoint> = {}): ExplorerPoint => ({
  id,
  country,
  lat,
  lon,
  ...extra
});

describe('globeExplorer helpers', () => {
  it('opts into city positions with provenance, preserving exact positions and rejecting invalid city coordinates', () => {
    const cityLocation = { name: 'Moscow', lat: 55.75204, lon: 37.61781, geonameId: 524901 };
    const regionLocation = { name: 'Sverdlovsk Oblast', lat: 56.83893, lon: 60.6057 };
    const result = finitePoints([
      { id: 'city', country: 'Russia', cityLocation, regionLocation },
      { id: 'exact', country: 'Russia', lat: 55.8, lon: 37.6, cityLocation, regionLocation },
      { id: 'region', country: 'Russia', regionLocation },
      { id: 'bad-region', country: 'Russia', regionLocation: { ...regionLocation, lon: 220 } },
      { id: 'bad', country: 'Russia', cityLocation: { ...cityLocation, lat: 100 } },
      { id: 'unknown', country: 'Russia' }
    ]);
    expect(result.map(p => p.id)).toEqual(['city', 'exact', 'region']);
    expect(result[0]).toMatchObject({ lat: cityLocation.lat, lon: cityLocation.lon, cityLocation, regionLocation: undefined });
    expect(result[1]).toMatchObject({ lat: 55.8, lon: 37.6, cityLocation: undefined, regionLocation: undefined });
    expect(result[2]).toMatchObject({ lat: regionLocation.lat, lon: regionLocation.lon, regionLocation });
  });
  it('keeps only points with real coordinates — nothing is invented', () => {
    const kept = finitePoints([
      point('a', 'Japan', 35.6, 139.7),
      { id: 'b', country: 'Japan' },
      { id: 'c', country: 'Japan', lat: Number.NaN, lon: 1 },
      { id: 'd', country: 'Russia', lat: -82, lon: 30 },
      { id: 'e', country: 'X', lat: 95, lon: 0 }
    ]);
    expect(kept.map((p) => p.id)).toEqual(['a', 'd']);
  });

  it('flies to the median of the country, not to its outlier', () => {
    const target = countryTarget(
      [
        point('1', 'France', 48.8, 2.3),
        point('2', 'France', 45.7, 4.8),
        point('3', 'France', 43.3, 5.4),
        point('4', 'France', -20.9, 55.5)
      ],
      'France'
    );
    expect(target.lat).toBeCloseTo(45.7, 5);
    expect(target.lon).toBeCloseTo(5.4, 5);
  });

  it('falls back to the resolver centroid for a country without located stations', () => {
    const target = countryTarget([point('1', 'France', 48.8, 2.3)], 'Japan');
    expect(target.lat).toBeGreaterThan(30);
    expect(target.lat).toBeLessThan(46);
    expect(target.lon).toBeGreaterThan(125);
  });

  it('selects points inside a viewport, including across the antimeridian', () => {
    const points = [point('fiji', 'Fiji', -17.7, 178.1), point('samoa', 'Samoa', -13.8, -171.8), point('paris', 'France', 48.8, 2.3)];
    const hits = pointsInBounds(points, { west: 170, east: -160, south: -30, north: 0 });
    expect(hits.map((p) => p.id).sort()).toEqual(['fiji', 'samoa']);
    expect(pointsInBounds(points, { west: -180, east: 180, south: 40, north: 60 }).map((p) => p.id)).toEqual(['paris']);
  });

  it('counts countries by located stations, largest first', () => {
    expect(countryCounts([point('1', 'France', 1, 1), point('2', 'Japan', 1, 1), point('3', 'France', 1, 1)])).toEqual([
      ['France', 2],
      ['Japan', 1]
    ]);
  });

  it('puts personal sources first, then editorial, keeping catalogue order otherwise', () => {
    const points = [point('c', 'F', 0, 0), point('e', 'F', 0, 0), point('p', 'F', 0, 0), point('d', 'F', 0, 0)];
    expect(orderPoints(points, ['p'], ['e', 'p']).map((x) => x.id)).toEqual(['p', 'e', 'c', 'd']);
  });

  it('filters by name, region and the translated country label', () => {
    const points = [
      point('1', 'France', 0, 0, { name: 'RMC FR', state: 'Provence' }),
      point('2', 'Ukraine', 0, 0, { name: 'Радіо Хартія' })
    ];
    const label = (c: string) => (c === 'Ukraine' ? 'Украина' : c);
    expect(filterPoints(points, 'хартія', label).map((p) => p.id)).toEqual(['2']);
    expect(filterPoints(points, 'украин', label).map((p) => p.id)).toEqual(['2']);
    expect(filterPoints(points, 'prov', label).map((p) => p.id)).toEqual(['1']);
    expect(filterPoints(points, '  ', label)).toHaveLength(2);
  });

  it('turns a heading drag into a panel size without dropping a selected source', () => {
    expect(nextPanelSize(-10, 'normal', false)).toBe('normal');
    expect(nextPanelSize(-60, 'normal', false)).toBe('expanded');
    expect(nextPanelSize(60, 'expanded', false)).toBe('normal');
    expect(nextPanelSize(60, 'normal', false)).toBe('collapsed');
    // A selected station keeps its compact card: no collapse below it.
    expect(nextPanelSize(60, 'normal', true)).toBe('normal');
  });

  it('maps counts to plural forms per locale', () => {
    expect(pluralForm(1, 'ru')).toBe('one');
    expect(pluralForm(3, 'ru')).toBe('few');
    expect(pluralForm(12, 'ru')).toBe('many');
    expect(pluralForm(583, 'ru')).toBe('few');
    expect(pluralForm(2, 'en')).toBe('other');
  });
});

describe('genre colours and geographic places', () => {
  it('gives every family its own colour and leaves an unknown tag neutral', async () => {
    const { GENRE_COLORS, NEUTRAL_POINT_COLOR, genreColorExpression, pointColor } = await import('./globeExplorer');
    const { GENRE_FAMILIES } = await import('../domain/contracts');
    expect(new Set(Object.values(GENRE_COLORS)).size).toBe(GENRE_FAMILIES.length);
    expect(pointColor(undefined)).toBe(NEUTRAL_POINT_COLOR);
    expect(pointColor('jazz')).toBe(GENRE_COLORS.jazz);
    const expression = genreColorExpression();
    expect(expression[0]).toBe('match');
    expect(expression.at(-1)).toBe(NEUTRAL_POINT_COLOR);
    expect(expression.length).toBe(3 + GENRE_FAMILIES.length * 2);
  });

  it('keeps all 98 co-located streams in one real place without moving nearby coordinates', async () => {
    const { groupMapPlaces } = await import('./globeExplorer');
    const streams = Array.from({ length: 98 }, (_, i) => point(`station-${i}`, 'Germany', 52.5, 13.4, { genre: i % 2 ? 'rock' : 'jazz' }));
    const neighbour = point('nearby', 'Germany', 52.50001, 13.4, { genre: 'jazz' });
    const places = groupMapPlaces([...streams, neighbour]);
    expect(places).toHaveLength(2);
    expect(places[0]).toMatchObject({ lat: 52.5, lon: 13.4, count: 98, genre: undefined });
    expect(places[0].ids).toEqual(streams.map(p => p.id));
    expect(places[1]).toMatchObject({ lat: 52.50001, lon: 13.4, count: 1, genre: 'jazz' });
    expect(streams[0].genre).toBe('jazz');
    expect(groupMapPlaces(streams.filter(p => p.genre === 'rock'))[0]).toMatchObject({ count: 49, genre: 'rock' });
  });

  it('boosts sparse isolated stations above dense singletons while keeping major hubs largest', async () => {
    const { computePlaceVisWeights, groupMapPlaces } = await import('./globeExplorer');
    const denseEurope = Array.from({ length: 20 }, (_, i) =>
      point(`eu-${i}`, 'Germany', 50 + (i % 5) * 0.4, 8 + Math.floor(i / 5) * 0.4)
    );
    const siberiaSolo = point('sib-1', 'Russia', 62.03, 129.73);
    const moscowHub = Array.from({ length: 200 }, (_, i) =>
      point(`msk-${i}`, 'Russia', 55.75, 37.62)
    );
    const weighted = computePlaceVisWeights(groupMapPlaces([...denseEurope, siberiaSolo, ...moscowHub]));
    const euWeight = weighted.find((p) => p.id === 'eu-0')!.visWeight;
    const sibWeight = weighted.find((p) => p.id === 'sib-1')!.visWeight;
    const mskWeight = weighted.find((p) => p.count === 200)!.visWeight;
    expect(sibWeight).toBeGreaterThan(euWeight);
    expect(sibWeight).toBeGreaterThanOrEqual(3.6);
    expect(mskWeight).toBeGreaterThan(sibWeight);
  });

  it('fans co-located stations out along a golden-angle spiral while leaving single stations untouched', async () => {
    const { spreadCoLocatedPoints } = await import('./globeExplorer');
    const solo = point('solo', 'Japan', 35.68, 139.65, { genre: 'jazz' });
    const hub = Array.from({ length: 12 }, (_, i) =>
      point(`hub-${i}`, 'Russia', 60.0, 30.3, { genre: i % 2 ? 'rock' : 'electronic' })
    );
    const spread = spreadCoLocatedPoints([solo, ...hub]);
    const soloOut = spread.find((p) => p.id === 'solo')!;
    expect(soloOut).toMatchObject({ lat: 35.68, lon: 139.65, anchorLat: 35.68, anchorLon: 139.65, spread: false });

    const hubOut = spread.filter((p) => p.id.startsWith('hub-'));
    expect(hubOut).toHaveLength(12);
    const uniqueCoords = new Set(hubOut.map((p) => `${p.lat.toFixed(5)}:${p.lon.toFixed(5)}`));
    expect(uniqueCoords.size).toBe(12);
    for (const item of hubOut) {
      expect(item.spread).toBe(true);
      expect(item.anchorLat).toBe(60.0);
      expect(item.anchorLon).toBe(30.3);
    }
    // High-latitude aspect ratio correction: lon spread exceeds lat spread at 60°N (cos 60° = 0.5).
    const maxDLat = Math.max(...hubOut.map((p) => Math.abs(p.lat - 60.0)));
    const maxDLon = Math.max(...hubOut.map((p) => Math.abs(p.lon - 30.3)));
    expect(maxDLon).toBeGreaterThan(maxDLat * 1.4);
  });
});
