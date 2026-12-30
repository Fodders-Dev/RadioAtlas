import { describe, expect, it, beforeEach } from 'vitest';
import { detectLiraInsight } from './liraInsights';
import { LIRA_QUIET_STORAGE_KEY, readLiraQuietMode, saveLiraQuietMode } from './liraQuietMode';
import type { StationLite } from '../types';
import type { TrackHistoryItem } from '../state/radio/types';

const makeStation = (overrides: Partial<StationLite> & Pick<StationLite, 'stationuuid' | 'name'>): StationLite => ({
  country: '',
  state: '',
  tags: '',
  favicon: '',
  url_resolved: 'https://stream.example.com/a',
  homepage: '',
  geo_lat: null,
  geo_long: null,
  ...overrides
});

const jpElectronic = makeStation({
  stationuuid: 'jp-1',
  name: 'Tokyo Synth Radio',
  country: 'Japan',
  tags: 'electronic, synthwave'
});

const krStation = makeStation({
  stationuuid: 'kr-1',
  name: 'Seoul Wave FM',
  country: 'South Korea',
  tags: 'electronic, indie'
});

const untaggedStation = makeStation({
  stationuuid: 'plain-1',
  name: 'Harbor Signal',
  country: '',
  tags: ''
});

const eveningMs = (year: number, monthIndex: number, day: number, hour = 21) =>
  new Date(year, monthIndex, day, hour, 30, 0).getTime();

describe('detectLiraInsight', () => {
  it('returns null when history is empty or has only one find (zero fabrication)', () => {
    const now = eveningMs(2026, 11, 20, 21);
    expect(
      detectLiraInsight({ trackHistory: [], knownStations: [jpElectronic], catalogPool: [krStation], now, locale: 'ru' })
    ).toBeNull();

    const single: TrackHistoryItem[] = [
      { id: '1', stationId: 'jp-1', stationName: jpElectronic.name, track: 'Artist - Track', timestamp: eveningMs(2026, 11, 19) }
    ];
    expect(
      detectLiraInsight({ trackHistory: single, knownStations: [jpElectronic], catalogPool: [krStation], now, locale: 'ru' })
    ).toBeNull();
  });

  it('detects 3 consecutive evenings of Japanese electronic stations and suggests Seoul in RU', () => {
    const now = eveningMs(2026, 11, 20, 20);
    const history: TrackHistoryItem[] = [
      { id: '1', stationId: 'jp-1', stationName: jpElectronic.name, track: 'Fishmans - Night Cruising', timestamp: eveningMs(2026, 11, 18, 21) },
      { id: '2', stationId: 'jp-1', stationName: jpElectronic.name, track: 'Cornelius - Point', timestamp: eveningMs(2026, 11, 19, 22) },
      { id: '3', stationId: 'jp-1', stationName: jpElectronic.name, track: 'Haruomi Hosono - Sports Men', timestamp: eveningMs(2026, 11, 20, 19) }
    ];

    const insight = detectLiraInsight({
      trackHistory: history,
      knownStations: [jpElectronic],
      catalogPool: [krStation],
      now,
      locale: 'ru'
    });

    expect(insight).not.toBeNull();
    expect(insight?.kind).toBe('genre-country-streak');
    expect(insight?.headline).toContain('3 вечера подряд');
    expect(insight?.headline).toContain('треки с японских электронных станций');
    expect(insight?.headline).toContain('Сеуле');
    expect(insight?.actionLabel).toBe('Послушать Сеул');
    expect(insight?.actionQuery).toContain('электронику');
    expect(insight?.actionQuery).toContain('Сеул');
    expect(insight?.apiSummary).toContain('3 вечера подряд');
    expect(insight?.neighborCountryCode).toBe('KR');
  });

  it('never counts two saves 10 minutes apart across midnight (23:55 and 00:05) as two evenings in a row', () => {
    const t1 = new Date(2026, 11, 19, 23, 55, 0).getTime();
    const t2 = new Date(2026, 11, 20, 0, 5, 0).getTime();
    const history: TrackHistoryItem[] = [
      { id: 'm1', stationId: 'jp-1', stationName: jpElectronic.name, track: 'Track 1', timestamp: t1 },
      { id: 'm2', stationId: 'jp-1', stationName: jpElectronic.name, track: 'Track 2', timestamp: t2 }
    ];

    expect(
      detectLiraInsight({ trackHistory: history, knownStations: [jpElectronic], catalogPool: [krStation], now: t2 + 60_000, locale: 'ru' })
    ).toBeNull();
  });

  it('counts two genuine consecutive evenings (~23.5h apart) as 2 evenings in a row', () => {
    const t1 = new Date(2026, 11, 19, 21, 0, 0).getTime();
    const t2 = new Date(2026, 11, 20, 20, 30, 0).getTime();
    const history: TrackHistoryItem[] = [
      { id: 'e1', stationId: 'jp-1', stationName: jpElectronic.name, track: 'Track 1', timestamp: t1 },
      { id: 'e2', stationId: 'jp-1', stationName: jpElectronic.name, track: 'Track 2', timestamp: t2 }
    ];

    const insight = detectLiraInsight({ trackHistory: history, knownStations: [jpElectronic], catalogPool: [krStation], now: t2 + 60_000, locale: 'ru' });
    expect(insight?.kind).toBe('genre-country-streak');
    expect(insight?.headline).toContain('2 вечера подряд');
    expect(insight?.headline).toContain('японских электронных станций');
  });

  it('supports English locale for the same 3-evening Japanese electronic streak', () => {
    const now = eveningMs(2026, 11, 20, 20);
    const history: TrackHistoryItem[] = [
      { id: '1', stationId: 'jp-1', stationName: jpElectronic.name, track: 'A - 1', timestamp: eveningMs(2026, 11, 18, 21) },
      { id: '2', stationId: 'jp-1', stationName: jpElectronic.name, track: 'B - 2', timestamp: eveningMs(2026, 11, 19, 22) },
      { id: '3', stationId: 'jp-1', stationName: jpElectronic.name, track: 'C - 3', timestamp: eveningMs(2026, 11, 20, 19) }
    ];

    const insight = detectLiraInsight({
      trackHistory: history,
      knownStations: [jpElectronic],
      catalogPool: [krStation],
      now,
      locale: 'en'
    });

    expect(insight?.kind).toBe('genre-country-streak');
    expect(insight?.headline).toContain('tracks from Japanese electronic stations 3 evenings in a row');
    expect(insight?.headline).toContain('Seoul');
    expect(insight?.actionLabel).toBe('Listen to Seoul');
  });

  it('falls back to station-loyalty when a single untagged station has 3+ finds', () => {
    const now = eveningMs(2026, 11, 20, 14);
    const history: TrackHistoryItem[] = [
      { id: '1', stationId: 'plain-1', stationName: 'Harbor Signal', track: 'T1', timestamp: eveningMs(2026, 11, 10, 12) },
      { id: '2', stationId: 'plain-1', stationName: 'Harbor Signal', track: 'T2', timestamp: eveningMs(2026, 11, 14, 15) },
      { id: '3', stationId: 'plain-1', stationName: 'Harbor Signal', track: 'T3', timestamp: eveningMs(2026, 11, 19, 13) }
    ];

    const insight = detectLiraInsight({
      trackHistory: history,
      knownStations: [untaggedStation],
      now,
      locale: 'ru'
    });

    expect(insight?.kind).toBe('station-loyalty');
    expect(insight?.headline).toContain('Harbor Signal');
    expect(insight?.headline).toContain('3 находки');
    expect(insight?.actionQuery).toContain('Harbor Signal');
  });

  it('falls back to time-ritual when finds span distinct stations at night across multiple days', () => {
    const s1 = makeStation({ stationuuid: 'u1', name: 'Night One' });
    const s2 = makeStation({ stationuuid: 'u2', name: 'Night Two' });
    const s3 = makeStation({ stationuuid: 'u3', name: 'Night Three' });
    const now = new Date(2026, 11, 20, 2, 15, 0).getTime();
    const history: TrackHistoryItem[] = [
      { id: '1', stationId: 'u1', stationName: 'Night One', track: 'T1', timestamp: new Date(2026, 11, 17, 1, 10).getTime() },
      { id: '2', stationId: 'u2', stationName: 'Night Two', track: 'T2', timestamp: new Date(2026, 11, 18, 2, 40).getTime() },
      { id: '3', stationId: 'u3', stationName: 'Night Three', track: 'T3', timestamp: new Date(2026, 11, 20, 0, 45).getTime() }
    ];

    const insight = detectLiraInsight({
      trackHistory: history,
      knownStations: [s1, s2, s3],
      now,
      locale: 'ru'
    });

    expect(insight?.kind).toBe('time-ritual');
    expect(insight?.headline).toContain('ночью');
    expect(insight?.headline).toContain('3 находки');
    expect(insight?.actionLabel).toBe('Тихое на ночь');
  });
});

describe('liraQuietMode', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defaults to false and persists true/false cleanly', () => {
    expect(readLiraQuietMode()).toBe(false);
    saveLiraQuietMode(true);
    expect(window.localStorage.getItem(LIRA_QUIET_STORAGE_KEY)).toBe('true');
    expect(readLiraQuietMode()).toBe(true);
    saveLiraQuietMode(false);
    expect(window.localStorage.getItem(LIRA_QUIET_STORAGE_KEY)).toBeNull();
    expect(readLiraQuietMode()).toBe(false);
  });
});
