import { describe, expect, it } from 'vitest';
import { resolvePlaceClock } from './placeClock';

describe('placeClock', () => {
  const fixedNow = new Date('2026-06-21T12:00:00Z');

  it('uses exact IANA timezone for single-zone countries like Japan', () => {
    const clock = resolvePlaceClock({
      lat: 35.68,
      lon: 139.65,
      country: 'Japan',
      now: fixedNow,
      locale: 'en-GB'
    });
    expect(clock.approximate).toBe(false);
    expect(clock.timeZone).toBe('Asia/Tokyo');
    expect(clock.time).toBe('21:00');
  });

  it('resolves curated cities in multi-timezone countries exactly', () => {
    const moscow = resolvePlaceClock({
      lat: 55.75,
      lon: 37.62,
      country: 'Russia',
      cityName: 'Moscow',
      now: fixedNow,
      locale: 'en-GB'
    });
    expect(moscow.approximate).toBe(false);
    expect(moscow.timeZone).toBe('Europe/Moscow');
    expect(moscow.time).toBe('15:00');
    expect(moscow.phase).toBe('day');

    const vladi = resolvePlaceClock({
      lat: 43.12,
      lon: 131.89,
      country: 'Russia',
      state: 'Владивосток',
      now: fixedNow,
      locale: 'en-GB'
    });
    expect(vladi.approximate).toBe(false);
    expect(vladi.time).toBe('22:00');
    expect(vladi.phase).toBe('night');

    const ny = resolvePlaceClock({
      lat: 40.71,
      lon: -74.01,
      country: 'United States',
      state: 'New York',
      now: fixedNow,
      locale: 'en-GB'
    });
    expect(ny.approximate).toBe(false);
    expect(ny.time).toBe('08:00');

    const la = resolvePlaceClock({
      lat: 34.05,
      lon: -118.24,
      country: 'United States',
      state: 'California',
      now: fixedNow,
      locale: 'en-GB'
    });
    expect(la.approximate).toBe(false);
    expect(la.time).toBe('05:00');
  });

  it('falls back honestly to an approximate longitude clock when city zone is unknown', () => {
    const clock = resolvePlaceClock({
      lat: 62.0,
      lon: 90.0,
      country: 'Russia',
      state: 'Unknown Region',
      now: fixedNow,
      locale: 'en-GB'
    });
    expect(clock.approximate).toBe(true);
    expect(clock.timeZone).toBeNull();
    expect(clock.time).toBe('18:00');
  });
});
