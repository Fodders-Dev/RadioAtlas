import { describe, expect, it } from 'vitest';
import { geoArea, geoContains } from 'd3-geo';
import {
  angularDistanceDeg,
  buildNightBandsGeoJSON,
  buildNightCityLightsGeoJSON,
  greatCircleArc,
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

  it('produces exact spherical night hemisphere caps covering antisolar and excluding subsolar', () => {
    const dates = [
      '2026-01-15T03:00:00Z',
      '2026-03-20T12:00:00Z',
      '2026-06-21T18:00:00Z',
      '2026-09-22T00:00:00Z',
      '2026-12-21T21:00:00Z'
    ];
    for (const iso of dates) {
      const date = new Date(iso);
      const bands = buildNightBandsGeoJSON(date);
      const sun = bands.subsolar;
      const antiLon = sun.lon > 0 ? sun.lon - 180 : sun.lon + 180;

      // Full twilight cap is ~half a sphere (2*pi steradians).
      expect(geoArea(bands.twilight.features[0]!)).toBeCloseTo(2 * Math.PI, 1);
      // Inner night bands strictly shrink.
      expect(geoArea(bands.midNight.features[0]!)).toBeLessThan(geoArea(bands.twilight.features[0]!));
      expect(geoArea(bands.deepNight.features[0]!)).toBeLessThan(geoArea(bands.midNight.features[0]!));

      for (const layer of [bands.twilight, bands.midNight, bands.deepNight]) {
        const poly = layer.features[0]!;
        expect(geoContains(poly, [antiLon, -sun.lat]), `antisolar inside night for ${iso}`).toBe(true);
        expect(geoContains(poly, [sun.lon, sun.lat]), `subsolar outside night for ${iso}`).toBe(false);
      }

      expect(solarElevationDeg(sun.lat, sun.lon, date)).toBeGreaterThan(85);
      expect(solarElevationDeg(-sun.lat, antiLon, date)).toBeLessThan(-85);
      expect(solarDayPhase(sun.lat, sun.lon, date)).toBe('day');
      expect(solarDayPhase(-sun.lat, antiLon, date)).toBe('night');
    }
  });

  it('emits night city lights only where the sun is near or below the horizon', () => {
    const date = new Date('2026-06-21T12:00:00Z');
    const fc = buildNightCityLightsGeoJSON(
      [{ id: 'tky', lat: 35.68, lon: 139.65, country: 'Japan', name: 'Tokyo' }],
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
