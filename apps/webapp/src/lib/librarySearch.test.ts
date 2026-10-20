import { describe, expect, it } from 'vitest';
import {
  buildLibrarySearchEntries,
  buildPersonalLibrarySearchEntries,
  filterLibraryEntries,
  filterPersonalLibrarySearchEntries,
  hasPersonalLibraryObjects
} from './librarySearch';
import type { StationLite } from '../types';
import type { FollowedStation, UserCollection } from '../domain/contracts';
import type { TrackHistoryItem } from '../state/radio/types';

const station = (id: string, extra: Partial<StationLite> = {}): StationLite =>
  ({
    stationuuid: id,
    name: id,
    url_resolved: `https://example/${id}`,
    country: '',
    tags: '',
    ...extra
  } as StationLite);

const collection = (id: string, name: string, stationIds: string[]): UserCollection => ({
  id,
  name,
  description: null,
  stationIds,
  isPublic: false,
  updatedAt: 0,
  createdAt: 0,
  pinned: false
});

const followed = (stationId: string): FollowedStation => ({
  stationId,
  stationName: stationId,
  country: '',
  createdAt: 0,
  pinned: false,
  alerts: []
});

const mapOf = (...stations: StationLite[]) =>
  new Map(stations.map((item) => [item.stationuuid, item]));

const find = (id: string, track: string, stationName: string, timestamp = 0): TrackHistoryItem => ({
  id,
  stationId: `station-${id}`,
  stationName,
  track,
  timestamp
});

const personalInput = (extra: Partial<{
  favorites: StationLite[];
  recent: StationLite[];
  collections: UserCollection[];
  followedStations: FollowedStation[];
  stationMap: Map<string, StationLite>;
  trackHistory: TrackHistoryItem[];
}> = {}) => ({
  favorites: [],
  recent: [],
  collections: [],
  followedStations: [],
  stationMap: mapOf(),
  trackHistory: [],
  ...extra
});

describe('buildLibrarySearchEntries', () => {
  it('unions favorites + recent + collections + follows, deduped by stationuuid', () => {
    const fav = station('a');
    const rec = station('b');
    const coll = station('c');
    const fol = station('d');
    const entries = buildLibrarySearchEntries({
      favorites: [fav],
      recent: [rec],
      collections: [collection('col1', 'Jazz', ['c'])],
      followedStations: [followed('d')],
      stationMap: mapOf(fav, rec, coll, fol)
    });
    expect(entries.map((e) => e.station.stationuuid).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('applies dedup priority favorite > collection > recent > followed', () => {
    const s = station('x');
    const entries = buildLibrarySearchEntries({
      favorites: [s],
      recent: [s],
      collections: [collection('col1', 'Jazz', ['x'])],
      followedStations: [followed('x')],
      stationMap: mapOf(s)
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].source).toEqual({ kind: 'favorite' });
  });

  it('labels a collection-only station with the collection name', () => {
    const s = station('x');
    const entries = buildLibrarySearchEntries({
      favorites: [],
      recent: [],
      collections: [collection('col1', 'Late Night', ['x'])],
      followedStations: [],
      stationMap: mapOf(s)
    });
    expect(entries[0].source).toEqual({ kind: 'collection', name: 'Late Night' });
  });

  it('skips collection/follow ids that do not resolve to a cached station', () => {
    const entries = buildLibrarySearchEntries({
      favorites: [],
      recent: [],
      collections: [collection('col1', 'Jazz', ['missing'])],
      followedStations: [followed('also-missing')],
      stationMap: mapOf()
    });
    expect(entries).toEqual([]);
  });
});

describe('filterLibraryEntries', () => {
  const entries = buildLibrarySearchEntries({
    favorites: [
      station('a', { name: 'Tokyo Jazz', country: 'Japan', tags: 'jazz,smooth' }),
      station('b', { name: 'Berlin Techno', country: 'Germany', tags: 'techno' })
    ],
    recent: [],
    collections: [],
    followedStations: [],
    stationMap: new Map()
  });

  it('returns the full set unchanged for an empty query', () => {
    expect(filterLibraryEntries(entries, '   ')).toHaveLength(2);
  });

  it('matches case-insensitively on the station name', () => {
    const out = filterLibraryEntries(entries, 'tokyo');
    expect(out.map((e) => e.station.stationuuid)).toEqual(['a']);
  });

  it('matches on country and on tags', () => {
    expect(filterLibraryEntries(entries, 'germany').map((e) => e.station.stationuuid)).toEqual([
      'b'
    ]);
    expect(filterLibraryEntries(entries, 'jazz').map((e) => e.station.stationuuid)).toEqual(['a']);
  });

  it('returns nothing when the library has no match', () => {
    expect(filterLibraryEntries(entries, 'salsa')).toEqual([]);
  });
});

describe('personal library search', () => {
  it('finds a saved track when there are no saved stations', () => {
    const input = personalInput({ trackHistory: [find('find-a', 'Blue in Green', 'North Jazz') ] });
    const results = filterPersonalLibrarySearchEntries(
      buildPersonalLibrarySearchEntries(input),
      'blue in'
    );

    expect(results).toEqual([{ kind: 'find', key: 'find:find-a', find: input.trackHistory[0] }]);
    expect(hasPersonalLibraryObjects(input)).toBe(true);
  });

  it('matches a find by the source station name, case-insensitively', () => {
    const input = personalInput({ trackHistory: [find('find-a', 'Blue in Green', 'Radio North')] });
    const results = filterPersonalLibrarySearchEntries(
      buildPersonalLibrarySearchEntries(input),
      'RADIO NOR'
    );

    expect(results.map((result) => result.key)).toEqual(['find:find-a']);
  });

  it('preserves separate finds for the same track saved at different moments', () => {
    const input = personalInput({ trackHistory: [
      find('find-early', 'Blue in Green', 'North Jazz', 100),
      find('find-late', 'Blue in Green', 'South Jazz', 200)
    ] });
    const results = filterPersonalLibrarySearchEntries(
      buildPersonalLibrarySearchEntries(input),
      'blue in green'
    );

    expect(results.map((result) => result.key)).toEqual(['find:find-early', 'find:find-late']);
    expect(results.map((result) => result.kind === 'find' ? result.find.timestamp : null)).toEqual([100, 200]);
  });

  it('returns a named playlist even when it is empty or its station ids are unresolved', () => {
    const input = personalInput({
      collections: [collection('empty', 'Night Sketches', []), collection('unresolved', 'Lost Radio', ['gone'])]
    });
    const results = filterPersonalLibrarySearchEntries(
      buildPersonalLibrarySearchEntries(input),
      'night sketch'
    );

    expect(results).toEqual([{ kind: 'playlist', key: 'playlist:empty', collection: input.collections[0] }]);
    expect(hasPersonalLibraryObjects(input)).toBe(true);
  });

  it('keeps the existing station deduplication priority and provenance', () => {
    const saved = station('shared', { name: 'Amber FM' });
    const input = personalInput({
      favorites: [saved],
      recent: [saved],
      collections: [collection('list', 'Late Night', ['shared'])],
      followedStations: [followed('shared')],
      stationMap: mapOf(saved)
    });
    const results = filterPersonalLibrarySearchEntries(
      buildPersonalLibrarySearchEntries(input),
      'amber'
    );

    expect(results).toEqual([{ kind: 'station', key: 'station:shared', station: saved, source: { kind: 'favorite' } }]);
  });

  it('does not call saved but unresolved objects an empty library or fabricate a match', () => {
    const input = personalInput({
      collections: [collection('unresolved', 'Unresolved Mix', ['gone'])],
      followedStations: [followed('also-gone')]
    });
    expect(buildPersonalLibrarySearchEntries(input)).toEqual([
      { kind: 'playlist', key: 'playlist:unresolved', collection: input.collections[0] }
    ]);
    expect(filterPersonalLibrarySearchEntries(buildPersonalLibrarySearchEntries(input), 'missing')).toEqual([]);
    expect(hasPersonalLibraryObjects(input)).toBe(true);
  });

  it('reports empty only when every personal source has no saved objects', () => {
    const empty = personalInput();
    expect(hasPersonalLibraryObjects(empty)).toBe(false);
    expect(hasPersonalLibraryObjects(personalInput({ recent: [station('recent')] }))).toBe(true);
  });
});
