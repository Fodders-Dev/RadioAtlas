import { describe, expect, it } from 'vitest';
import { countryFlagEmoji, pickHomeMemory } from './homeMemory';
import type { TrackHistoryItem } from '../state/radio/types';
import type { StationLite } from '../types';

const MS_PER_DAY = 86_400_000;
const NOW = new Date(2026, 11, 28, 22, 0, 0).getTime();

const makeStation = (overrides: Partial<StationLite> = {}): StationLite => ({
  stationuuid: 'tokyo-1',
  name: 'Tokyo FM Wave',
  url_resolved: 'https://stream.example.com/tokyo.mp3',
  homepage: '',
  favicon: '',
  country: 'Japan',
  state: 'Tokyo',
  tags: 'electronic,ambient',
  geo_lat: 35.6762,
  geo_long: 139.6503,
  ...overrides
});

const makeFind = (overrides: Partial<TrackHistoryItem> = {}): TrackHistoryItem => ({
  id: 'find-1',
  stationId: 'tokyo-1',
  stationName: 'Tokyo FM Wave',
  track: 'Fishmans — Night Cruising',
  timestamp: NOW - 12 * MS_PER_DAY,
  ...overrides
});

describe('homeMemory', () => {
  it('returns empty string for invalid codes and emoji flags for valid ISO codes', () => {
    expect(countryFlagEmoji('JP')).toBe('🇯🇵');
    expect(countryFlagEmoji('fr')).toBe('🇫🇷');
    expect(countryFlagEmoji('RU')).toBe('🇷🇺');
    expect(countryFlagEmoji('')).toBe('');
    expect(countryFlagEmoji('USA')).toBe('');
    expect(countryFlagEmoji('12')).toBe('');
  });

  it('returns null when history is empty or contains only blank items', () => {
    expect(pickHomeMemory({ trackHistory: [], knownStations: [], sessionSeed: 1, now: NOW, locale: 'ru' })).toBeNull();
    expect(
      pickHomeMemory({
        trackHistory: [makeFind({ track: '   ' })],
        knownStations: [makeStation()],
        sessionSeed: 1,
        now: NOW,
        locale: 'ru'
      })
    ).toBeNull();
  });

  it('prefers multi-day-old finds over today finds and computes exact station find count', () => {
    const finds: TrackHistoryItem[] = [
      makeFind({ id: 'today-1', stationId: 'recent-1', stationName: 'Now Radio', track: 'Fresh Cut', timestamp: NOW - 5 * 60_000 }),
      makeFind({ id: 'old-1', stationId: 'tokyo-1', timestamp: NOW - 12 * MS_PER_DAY }),
      ...Array.from({ length: 6 }, (_, i) =>
        makeFind({ id: `old-${i + 2}`, stationId: 'tokyo-1', track: `Track ${i + 2}`, timestamp: NOW - (10 - i) * MS_PER_DAY })
      )
    ];
    const memory = pickHomeMemory({
      trackHistory: finds,
      knownStations: [makeStation(), makeStation({ stationuuid: 'recent-1', name: 'Now Radio', country: 'France', state: 'Paris' })],
      sessionSeed: 42,
      now: NOW,
      locale: 'ru'
    });
    expect(memory).not.toBeNull();
    expect(memory?.find.stationId).toBe('tokyo-1');
    expect(memory?.stationFindCount).toBe(7);
    expect(memory?.ageKind).toBe('days');
    expect(memory?.flagEmoji).toBe('🇯🇵');
    expect(memory?.placeLabel).toBe('Tokyo');
    expect(memory?.countryCode).toBe('JP');
  });

  it('classifies yesterday, today, and unknown timestamps honestly', () => {
    const yest = pickHomeMemory({
      trackHistory: [makeFind({ id: 'y', timestamp: NOW - MS_PER_DAY })],
      knownStations: [makeStation()],
      sessionSeed: 1,
      now: NOW,
      locale: 'ru'
    });
    expect(yest?.ageKind).toBe('yesterday');
    expect(yest?.daysAgo).toBe(1);

    const today = pickHomeMemory({
      trackHistory: [makeFind({ id: 't', timestamp: NOW - 60_000 })],
      knownStations: [makeStation()],
      sessionSeed: 1,
      now: NOW,
      locale: 'ru'
    });
    expect(today?.ageKind).toBe('today');
    expect(today?.daysAgo).toBe(0);

    const unknown = pickHomeMemory({
      trackHistory: [makeFind({ id: 'u', timestamp: 0 })],
      knownStations: [],
      sessionSeed: 1,
      now: NOW,
      locale: 'ru'
    });
    expect(unknown?.ageKind).toBe('unknown');
    expect(unknown?.daysAgo).toBeNull();
    expect(unknown?.placeLabel).toBe('');
    expect(unknown?.flagEmoji).toBe('');
    expect(unknown?.station).toBeNull();
  });

  it('falls back to localized country when state is empty or matches country', () => {
    const memory = pickHomeMemory({
      trackHistory: [makeFind()],
      knownStations: [makeStation({ state: 'Japan' })],
      sessionSeed: 1,
      now: NOW,
      locale: 'ru'
    });
    expect(memory?.placeLabel).toBe('Япония');
  });

  it('rotates deterministically across session seeds', () => {
    const finds: TrackHistoryItem[] = [
      makeFind({ id: 'a', stationId: 's1', stationName: 'S1', track: 'Song A', timestamp: NOW - 10 * MS_PER_DAY }),
      makeFind({ id: 'b', stationId: 's2', stationName: 'S2', track: 'Song B', timestamp: NOW - 11 * MS_PER_DAY }),
      makeFind({ id: 'c', stationId: 's3', stationName: 'S3', track: 'Song C', timestamp: NOW - 12 * MS_PER_DAY })
    ];
    const stations = [
      makeStation({ stationuuid: 's1', name: 'S1', country: 'Japan', state: 'Tokyo' }),
      makeStation({ stationuuid: 's2', name: 'S2', country: 'France', state: 'Paris' }),
      makeStation({ stationuuid: 's3', name: 'S3', country: 'Brazil', state: 'Rio' })
    ];
    const first = pickHomeMemory({ trackHistory: finds, knownStations: stations, sessionSeed: 1, now: NOW, locale: 'en' });
    const firstAgain = pickHomeMemory({ trackHistory: finds, knownStations: stations, sessionSeed: 1, now: NOW, locale: 'en' });
    expect(first?.find.id).toBe(firstAgain?.find.id);
    const seen = new Set<string>();
    for (let seed = 0; seed < 20; seed += 1) {
      const m = pickHomeMemory({ trackHistory: finds, knownStations: stations, sessionSeed: seed, now: NOW, locale: 'en' });
      if (m) seen.add(m.find.id);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });
});
