import { describe, expect, it } from 'vitest';
import type { StationLite } from '../types';
import type { TrackHistoryItem } from '../state/radio/types';
import { buildMusicPassport, formatPassportShareText } from './musicPassport';

const makeStation = (id: string, name: string, country: string, state: string): StationLite => ({
  stationuuid: id,
  name,
  url_resolved: `https://radio.test/${id}.mp3`,
  homepage: '',
  favicon: '',
  country,
  state,
  tags: 'jazz',
  geo_lat: 0,
  geo_long: 0
});

describe('musicPassport', () => {
  it('returns an honest empty summary when trackHistory is empty', () => {
    const empty = buildMusicPassport({
      trackHistory: [],
      knownStations: [],
      locale: 'ru'
    });
    expect(empty.totalFinds).toBe(0);
    expect(empty.countries).toEqual([]);
    expect(empty.uniqueCityCount).toBe(0);
    expect(empty.topStations).toEqual([]);
    expect(empty.months).toEqual([]);
    expect(empty.firstFindAt).toBeNull();
    expect(empty.lastFindAt).toBeNull();
  });

  it('aggregates countries, cities, top stations, and monthly recaps cleanly', () => {
    const tokyo = makeStation('st-tky', 'Tokyo FM', 'Japan', 'Tokyo');
    const osaka = makeStation('st-osk', 'Osaka Jazz', 'Japan', 'Osaka');
    const sao = makeStation('st-gru', 'Brasil Som', 'Brazil', 'São Paulo');

    const trackHistory: TrackHistoryItem[] = [
      { id: '1', stationId: 'st-tky', stationName: 'Tokyo FM', track: 'Fishmans — Night Cruising', timestamp: Date.UTC(2026, 11, 20, 18) },
      { id: '2', stationId: 'st-tky', stationName: 'Tokyo FM', track: 'Casiopea — Domino Line', timestamp: Date.UTC(2026, 11, 15, 20) },
      { id: '3', stationId: 'st-osk', stationName: 'Osaka Jazz', track: 'Lamp — Hatachi No Koi', timestamp: Date.UTC(2026, 11, 5, 19) },
      { id: '4', stationId: 'st-gru', stationName: 'Brasil Som', track: 'Tim Maia — Ela Partiu', timestamp: Date.UTC(2026, 10, 14, 15) }
    ];

    const summary = buildMusicPassport({
      trackHistory,
      knownStations: [tokyo, osaka, sao],
      locale: 'ru'
    });

    expect(summary.totalFinds).toBe(4);
    expect(summary.countries.length).toBe(2);
    expect(summary.countries[0]?.country).toBe('Japan');
    expect(summary.countries[0]?.findCount).toBe(3);
    expect(summary.countries[0]?.stationCount).toBe(2);
    expect(summary.countries[0]?.cities).toEqual(['Osaka', 'Tokyo']);
    expect(summary.uniqueCityCount).toBe(3);

    expect(summary.topStations[0]?.stationId).toBe('st-tky');
    expect(summary.topStations[0]?.findCount).toBe(2);
    expect(summary.topStations[0]?.latestTrack).toBe('Fishmans — Night Cruising');

    expect(summary.months.map((m) => m.key)).toEqual(['2026-12', '2026-11']);
    expect(summary.months[0]?.findCount).toBe(3);
    expect(summary.months[0]?.topStationName).toBe('Tokyo FM');
    expect(summary.months[1]?.findCount).toBe(1);

    const shareRu = formatPassportShareText(summary, summary.months[0]!, 'ru');
    expect(shareRu).toContain('RadioAtlas');
    expect(shareRu).toContain('Tokyo FM');
    expect(shareRu).toContain('Fishmans — Night Cruising');

    const shareEn = formatPassportShareText(summary, null, 'en');
    expect(shareEn).toContain('4 finds');
    expect(shareEn).toContain('2 countries');
  });
});
