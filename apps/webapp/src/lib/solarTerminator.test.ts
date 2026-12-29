import { describe, expect, it } from 'vitest';
import {
  angularDistanceDeg,
  buildNightBandsGeoJSON,
  buildNightCityLightsGeoJSON,
  greatCircleArc,
  isPointInPlanarRing,
  signedPlanarArea,
  solarDayPhase,
  solarElevationDeg,
  subsolarPoint
} from './solarTerminator';

describe('solarTerminator', () => {
  it('computes accurate subsolar latitude and longitude across seasons', () => {
    const june = subsolarPoint(new Date('2026-06-21T12:00:00Z'));
    expect(june.lat).toBeGreaterThan(22.5);
    expect(june.lat).toBeLessThan(24);
    expect(Math.abs(june.lon)).toBeLessThan(2);

    const dec = subsolarPoint(new Date('2026-12-21T12:00:00Z'));
    expect(dec.lat).toBeLessThan(-22.5);
    expect(dec.lat).toBeGreaterThan(-24);
    expect(Math.abs(dec.lon)).toBeLessThan(2);

    const eq = subsolarPoint(new Date('2026-03-20T12:00:00Z'));
    expect(Math.abs(eq.lat)).toBeLessThan(1.5);
  });

  it('produces RFC-7946 CCW night polygons covering antisolar and strictly excluding subsolar', () => {
    const dates = [
      '2026-01-15T03:00:00Z',
      '2026-03-20T12:00:00Z',
      '2026-06-21T12:00:00Z',
      '2026-06-21T00:00:00Z',
      '2026-06-21T18:00:00Z',
      '2026-09-22T00:00:00Z',
      '2026-12-21T12:00:00Z',
      '2026-12-21T21:00:00Z'
    ];
    for (const iso of dates) {
      const date = new Date(iso);
      const bands = buildNightBandsGeoJSON(date);
      const sun = bands.subsolar;
      const antiLon = sun.lon > 0 ? sun.lon - 180 : sun.lon + 180;

      const twilightArea = signedPlanarArea(bands.twilight.features[0]!.geometry.coordinates[0]!);
      const midArea = signedPlanarArea(bands.midNight.features[0]!.geometry.coordinates[0]!);
      const deepArea = signedPlanarArea(bands.deepNight.features[0]!.geometry.coordinates[0]!);

      // Strictly counter-clockwise exterior rings in RFC 7946 lon/lat coordinates.
      expect(twilightArea, `twilight CCW for ${iso}`).toBeGreaterThan(0);
      expect(midArea, `midNight CCW for ${iso}`).toBeGreaterThan(0);
      expect(deepArea, `deepNight CCW for ${iso}`).toBeGreaterThan(0);
      expect(midArea).toBeLessThan(twilightArea);
      expect(deepArea).toBeLessThan(midArea);

      for (const layer of [bands.twilight, bands.midNight, bands.deepNight]) {
        const ring = layer.features[0]!.geometry.coordinates[0]!;
        for (const [lon = 0, lat = 0] of ring) {
          expect(lon).toBeGreaterThanOrEqual(-180);
          expect(lon).toBeLessThanOrEqual(180);
          expect(lat).toBeGreaterThanOrEqual(-85.0511);
          expect(lat).toBeLessThanOrEqual(85.0511);
        }
        expect(isPointInPlanarRing(ring, antiLon, -sun.lat), `antisolar inside night for ${iso}`).toBe(true);
        expect(isPointInPlanarRing(ring, sun.lon, sun.lat), `subsolar outside night for ${iso}`).toBe(false);
      }

      const termCoords = bands.terminatorLine.features[0]!.geometry.coordinates as Array<[number, number]>;
      for (let i = 1; i < termCoords.length; i += 1) {
        expect(Math.abs(termCoords[i]![0] - termCoords[i - 1]![0])).toBeLessThanOrEqual(180);
      }

      expect(solarElevationDeg(sun.lat, sun.lon, date)).toBeGreaterThan(85);
      expect(solarElevationDeg(-sun.lat, antiLon, date)).toBeLessThan(-85);
      expect(solarDayPhase(sun.lat, sun.lon, date)).toBe('day');
      expect(solarDayPhase(-sun.lat, antiLon, date)).toBe('night');
    }
  });

  it('places London in day and Tokyo in night at June noon UTC, and reverses at midnight UTC', () => {
    const noon = buildNightBandsGeoJSON(new Date('2026-06-21T12:00:00Z'));
    const noonRing = noon.twilight.features[0]!.geometry.coordinates[0]!;
    expect(isPointInPlanarRing(noonRing, -0.13, 51.51), 'London sunlit at 12:00Z').toBe(false);
    expect(isPointInPlanarRing(noonRing, 139.65, 35.68), 'Tokyo dark at 12:00Z').toBe(true);

    const midnight = buildNightBandsGeoJSON(new Date('2026-06-21T00:00:00Z'));
    const midnightRing = midnight.twilight.features[0]!.geometry.coordinates[0]!;
    expect(isPointInPlanarRing(midnightRing, -0.13, 51.51), 'London dark at 00:00Z').toBe(true);
    expect(isPointInPlanarRing(midnightRing, 139.65, 35.68), 'Tokyo sunlit at 00:00Z').toBe(false);
  });

  it('emits night city lights only where the sun is near or below the horizon and caps dense station clusters', () => {
    const date = new Date('2026-06-21T12:00:00Z');
    const denseEurope = Array.from({ length: 200 }, (_, i) => ({
      id: `eu-${i}`,
      lat: 50 + (i % 10) * 0.05,
      lon: 10 + Math.floor(i / 10) * 0.05,
      country: 'Germany',
      name: `EU ${i}`
    }));
    const fc = buildNightCityLightsGeoJSON(
      [{ id: 'tky', lat: 35.68, lon: 139.65, country: 'Japan', name: 'Tokyo' }, ...denseEurope],
      date
    );
    expect(fc.features.length).toBeGreaterThan(20);
    for (const feature of fc.features) {
      const [lon, lat] = feature.geometry.coordinates;
      expect(solarElevationDeg(lat, lon, date)).toBeLessThan(2);
    }
  });

  it('splits trans-Pacific great-circle arcs across the antimeridian', () => {
    const tokyo = { lat: 35.68, lon: 139.65 };
    const sf = { lat: 37.77, lon: -122.42 };
    expect(angularDistanceDeg(tokyo, sf)).toBeGreaterThan(70);
    expect(angularDistanceDeg(tokyo, sf)).toBeLessThan(85);
    const arc = greatCircleArc(tokyo, sf, 48);
    expect(arc.features[0]!.geometry.type).toBe('MultiLineString');
  });

  it('keeps short arcs as a single LineString', () => {
    const london = { lat: 51.51, lon: -0.13 };
    const paris = { lat: 48.86, lon: 2.35 };
    const arc = greatCircleArc(london, paris, 24);
    expect(arc.features[0]!.geometry.type).toBe('LineString');
  });
});
