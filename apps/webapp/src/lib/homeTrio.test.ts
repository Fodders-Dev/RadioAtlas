import { describe, expect, it } from 'vitest';
import type { StationLite } from '../types';
import { exactStationGenreLabel, pickHomeTrio } from './homeTrio';
import { stationGenreFamily } from './stationGenre';

const makeStation = (id: string, name: string, country: string, tags: string, lastcheckok?: 0 | 1): StationLite => ({
  stationuuid: id,
  name,
  url: `https://stream.example.com/${id}`,
  url_resolved: `https://stream.example.com/${id}`,
  homepage: '',
  favicon: '',
  country,
  state: '',
  tags,
  bitrate: 128,
  geo_lat: null,
  geo_long: null,
  lastcheckok: lastcheckok ?? 1
});

describe('pickHomeTrio', () => {
  const richPool: StationLite[] = [
    makeStation('lead', 'Lead Station', 'Greece', 'oldies, pop'),
    makeStation('pop-1', 'Pop One', 'Germany', 'pop'),
    makeStation('pop-2', 'Pop Two', 'France', 'pop'),
    makeStation('pop-3', 'Pop Three', 'Spain', 'pop'),
    makeStation('rock-1', 'Russian Rock FM', 'Russia', 'rock'),
    makeStation('dnb-1', 'DnBRadio.com', 'Germany', 'dnb, drum and bass'),
    makeStation('hiphop-1', '2000 FM Hip-Hop', 'United States', 'hip hop'),
    makeStation('jazz-1', 'Tokyo Jazz', 'Japan', 'jazz'),
    makeStation('ambient-1', 'Nordic Ambient', 'Norway', 'ambient'),
    makeStation('folk-1', 'Oaxaca Folk', 'Mexico', 'folk, world music'),
    makeStation('dead-1', 'Dead FM', 'Italy', 'rock', 0)
  ];

  it('cold start selects 3 distinct genre families and excludes the active/dead stations', () => {
    const trio = pickHomeTrio({ pool: richPool, excludeId: 'lead', offset: 0 });
    expect(trio).toHaveLength(3);
    expect(trio.some((s) => s.stationuuid === 'lead' || s.stationuuid === 'dead-1')).toBe(false);
    const families = new Set(trio.map((s) => stationGenreFamily(s)));
    expect(families.size).toBe(3);
  });

  it('offset cycles through fresh candidates without repeating the active station', () => {
    const first = pickHomeTrio({ pool: richPool, excludeId: 'lead', offset: 0 }).map((s) => s.stationuuid);
    const second = pickHomeTrio({ pool: richPool, excludeId: 'lead', offset: 1 }).map((s) => s.stationuuid);
    expect(second).toHaveLength(3);
    expect(second).not.toEqual(first);
    expect(second).not.toContain('lead');
  });

  it('returning listener gets 1 familiar, 1 different, and 1 unexplored family on offset 0', () => {
    const favorites = [makeStation('fav-rock', 'Favorite Rock', 'Russia', 'rock')];
    const trio = pickHomeTrio({ pool: richPool, excludeId: 'lead', offset: 0, favorites });
    expect(trio).toHaveLength(3);
    expect(stationGenreFamily(trio[0])).toBe('rock');
    expect(stationGenreFamily(trio[1])).not.toBe('rock');
    expect(stationGenreFamily(trio[2])).not.toBe('rock');
    expect(new Set(trio.map((s) => stationGenreFamily(s))).size).toBe(3);
  });

  it('sparse pool returns only real available candidates without errors', () => {
    const two = [makeStation('a', 'A', 'Japan', 'jazz'), makeStation('b', 'B', 'Germany', 'rock')];
    expect(pickHomeTrio({ pool: two, excludeId: 'a' }).map((s) => s.stationuuid)).toEqual(['b']);
    expect(pickHomeTrio({ pool: [two[0]], excludeId: 'a' })).toEqual([]);
  });

  it('exactStationGenreLabel uses fine genre slug rather than coarse family', () => {
    const disco = makeStation('d', 'Disco Night', 'France', 'disco');
    const t = (key: string) => (key === 'genre.disco' ? 'Диско' : key);
    expect(exactStationGenreLabel(disco, t, 'ru')).toBe('Диско');
  });
});
