import { describe, expect, it } from 'vitest';
import type { StationLite } from '../types';
import type { TrackHistoryItem } from '../state/radio/types';
import {
  buildMusicPassport,
  formatPassportShareText,
  formatPassportStatLabel,
  PASSPORT_STYLES
} from './musicPassport';

const makeStation = (
  id: string,
  name: string,
  country: string,
  state: string,
  lat = 0,
  lon = 0
): StationLite => ({
  stationuuid: id,
  name,
  url_resolved: `https://radio.test/${id}.mp3`,
  homepage: '',
  favicon: '',
  country,
  state,
  tags: 'jazz',
  geo_lat: lat,
  geo_long: lon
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
    expect(empty.routePoints).toEqual([]);
    expect(empty.firstFindAt).toBeNull();
    expect(empty.lastFindAt).toBeNull();
  });

  it('aggregates per-month cityCount, strictly scoped share flags, routePoints, and Russian/English pluralization', () => {
    const tokyo = makeStation('st-tky', 'Tokyo FM', 'Japan', 'Tokyo', 35.68, 139.65);
    const osaka = makeStation('st-osk', 'Osaka Jazz', 'Japan', 'Osaka', 34.69, 135.5);
    const rio = makeStation('st-rio', 'Rio Beats', 'Brazil', 'Rio de Janeiro', -22.91, -43.17);

    const trackHistory: TrackHistoryItem[] = [
      { id: '1', stationId: 'st-tky', stationName: 'Tokyo FM', track: 'Fishmans — Night Cruising', timestamp: Date.UTC(2026, 11, 20, 18) },
      { id: '2', stationId: 'st-tky', stationName: 'Tokyo FM', track: 'Casiopea — Domino Line', timestamp: Date.UTC(2026, 11, 15, 20) },
      { id: '3', stationId: 'st-osk', stationName: 'Osaka Jazz', track: 'Lamp — Hatachi No Koi', timestamp: Date.UTC(2026, 11, 5, 19) },
      { id: '4', stationId: 'st-rio', stationName: 'Rio Beats', track: 'Gilberto Gil — Palco', timestamp: Date.UTC(2026, 10, 14, 15) }
    ];

    const summary = buildMusicPassport({
      trackHistory,
      knownStations: [tokyo, osaka, rio],
      locale: 'ru'
    });

    expect(summary.totalFinds).toBe(4);
    expect(summary.countries.length).toBe(2);
    expect(summary.countries[0]?.country).toBe('Japan');
    expect(summary.countries[0]?.findCount).toBe(3);
    expect(summary.countries[0]?.stationCount).toBe(2);
    expect(summary.countries[0]?.cities).toEqual(['Osaka', 'Tokyo']);
    expect(summary.uniqueCityCount).toBe(3);
    expect(summary.routePoints.length).toBe(3);
    expect(summary.serialCode).toBe('RA-26 · 04JP');

    expect(summary.topStations[0]?.stationId).toBe('st-tky');
    expect(summary.topStations[0]?.findCount).toBe(2);
    expect(summary.topStations[0]?.latestTrack).toBe('Fishmans — Night Cruising');

    expect(summary.months.map((m) => m.key)).toEqual(['2026-12', '2026-11']);
    const dec = summary.months[0]!;
    const nov = summary.months[1]!;

    expect(dec.findCount).toBe(3);
    expect(dec.cityCount).toBe(2);
    expect(dec.topStationName).toBe('Tokyo FM');
    expect(dec.routePoints.length).toBe(2);

    // Regression: November MUST report 1 city (not all-time 3) and ONLY Brazil flag.
    expect(nov.findCount).toBe(1);
    expect(nov.countryCount).toBe(1);
    expect(nov.cityCount).toBe(1);
    expect(nov.countryStamps.map((s) => s.flagEmoji)).toEqual(['🇧🇷']);
    expect(nov.routePoints.length).toBe(1);

    const shareNovRu = formatPassportShareText(summary, nov, 'ru');
    expect(shareNovRu).toContain('1 находка · 1 страна');
    expect(shareNovRu).toContain('🇧🇷');
    expect(shareNovRu).not.toContain('🇯🇵');
    expect(shareNovRu).toContain('Rio Beats');

    const shareNovEn = formatPassportShareText(summary, nov, 'en');
    expect(shareNovEn).toContain('1 find · 1 country');
    expect(shareNovEn).toContain('🇧🇷');
    expect(shareNovEn).not.toContain('🇯🇵');

    const shareAllEn = formatPassportShareText(summary, null, 'en');
    expect(shareAllEn).toContain('4 finds · 2 countries');
  });

  it('pluralizes stat labels accurately in Russian and English', () => {
    expect(formatPassportStatLabel('countries', 1, 'ru')).toBe('страна');
    expect(formatPassportStatLabel('countries', 3, 'ru')).toBe('страны');
    expect(formatPassportStatLabel('countries', 5, 'ru')).toBe('стран');
    expect(formatPassportStatLabel('cities', 1, 'ru')).toBe('город');
    expect(formatPassportStatLabel('cities', 4, 'ru')).toBe('города');
    expect(formatPassportStatLabel('cities', 5, 'ru')).toBe('городов');
    expect(formatPassportStatLabel('finds', 1, 'ru')).toBe('находка');
    expect(formatPassportStatLabel('finds', 2, 'ru')).toBe('находки');
    expect(formatPassportStatLabel('finds', 7, 'ru')).toBe('находок');

    expect(formatPassportStatLabel('countries', 1, 'en')).toBe('country');
    expect(formatPassportStatLabel('countries', 2, 'en')).toBe('countries');
    expect(formatPassportStatLabel('cities', 1, 'en')).toBe('city');
    expect(formatPassportStatLabel('cities', 2, 'en')).toBe('cities');
    expect(formatPassportStatLabel('finds', 1, 'en')).toBe('find');
    expect(formatPassportStatLabel('finds', 2, 'en')).toBe('finds');
  });

  it('keeps all 4 original passport styles free and gates only the 3 bespoke collector editions', () => {
    const freeIds = PASSPORT_STYLES.filter((s) => !s.collector).map((s) => s.id);
    const collectorIds = PASSPORT_STYLES.filter((s) => s.collector).map((s) => s.id);
    expect(freeIds).toEqual(['paper', 'night-earth', 'vinyl-gold', 'aurora-ink']);
    expect(collectorIds).toEqual(['obi-strip', 'air-mail', 'brass-atlas']);
  });
});
