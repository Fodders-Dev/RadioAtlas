import type { StationLite } from '../types';
import type { FollowedStation, UserCollection } from '../domain/contracts';
import type { TrackHistoryItem } from '../state/radio/types';
import { normalizeStationName, stationLocation } from './stationUtils';

// The source a matched station was pulled from, used for the non-tappable
// per-result label. `collection` carries the collection's display name.
export type LibrarySearchSource =
  | { kind: 'favorite' }
  | { kind: 'collection'; name: string }
  | { kind: 'recent' }
  | { kind: 'followed' };

export type LibrarySearchEntry = {
  station: StationLite;
  source: LibrarySearchSource;
};

export type PersonalLibrarySearchEntry =
  | ({ kind: 'station'; key: string } & LibrarySearchEntry)
  | { kind: 'find'; key: string; find: TrackHistoryItem }
  | { kind: 'playlist'; key: string; collection: UserCollection };

type BuildInput = {
  favorites: StationLite[];
  recent: StationLite[];
  collections: UserCollection[];
  followedStations: FollowedStation[];
  // Resolves a stationId (collections/follows only hold ids) to a full record.
  stationMap: Map<string, StationLite>;
};

export type PersonalLibraryBuildInput = BuildInput & {
  trackHistory: TrackHistoryItem[];
};

export type PersonalLibraryObjectsInput = Pick<
  PersonalLibraryBuildInput,
  'favorites' | 'recent' | 'collections' | 'followedStations' | 'trackHistory'
>;

// Union of the user's own library — favorites + recent + every collection's
// stations + follows — deduped by stationuuid. Dedup PRIORITY (first wins, and
// also decides the label): favorite > collection(name) > recent > followed.
// Collections/follows that don't resolve to a cached station are skipped (they
// can't be played anyway), mirroring resolveCollectionStations in Library.
export const buildLibrarySearchEntries = ({
  favorites,
  recent,
  collections,
  followedStations,
  stationMap
}: BuildInput): LibrarySearchEntry[] => {
  const byId = new Map<string, LibrarySearchEntry>();
  const add = (station: StationLite | undefined, source: LibrarySearchSource) => {
    if (!station || byId.has(station.stationuuid)) return;
    byId.set(station.stationuuid, { station, source });
  };

  favorites.forEach((station) => add(station, { kind: 'favorite' }));
  collections.forEach((collection) =>
    collection.stationIds.forEach((id) =>
      add(stationMap.get(id), { kind: 'collection', name: collection.name })
    )
  );
  recent.forEach((station) => add(station, { kind: 'recent' }));
  followedStations.forEach((followed) =>
    add(stationMap.get(followed.stationId), { kind: 'followed' })
  );

  return [...byId.values()];
};

// Lower-cased "name + location + country + tags" blob the query matches against.
const haystack = (station: StationLite) =>
  [normalizeStationName(station.name), stationLocation(station), station.country, station.tags]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

// Case-insensitive substring filter over the library set. Empty query returns
// the full set unchanged (the caller renders the normal tabs in that case).
export const filterLibraryEntries = (
  entries: LibrarySearchEntry[],
  query: string
): LibrarySearchEntry[] => {
  const needle = query.trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter((entry) => haystack(entry.station).includes(needle));
};

// The personal search keeps the station set and its dedup/provenance contract
// intact, then adds finds and playlists as distinct objects. Finds are keyed by
// their history id (the same track may be captured more than once); playlists
// remain searchable even when empty or when their station ids are unresolved.
export const buildPersonalLibrarySearchEntries = ({
  favorites,
  recent,
  collections,
  followedStations,
  stationMap,
  trackHistory
}: PersonalLibraryBuildInput): PersonalLibrarySearchEntry[] => {
  const stations = buildLibrarySearchEntries({
    favorites,
    recent,
    collections,
    followedStations,
    stationMap
  });

  return [
    ...stations.map((entry) => ({
      kind: 'station' as const,
      key: `station:${entry.station.stationuuid}`,
      ...entry
    })),
    ...trackHistory.map((find) => ({
      kind: 'find' as const,
      key: `find:${find.id}`,
      find
    })),
    ...collections.map((collection) => ({
      kind: 'playlist' as const,
      key: `playlist:${collection.id}`,
      collection
    }))
  ];
};

export const filterPersonalLibrarySearchEntries = (
  entries: PersonalLibrarySearchEntry[],
  query: string
): PersonalLibrarySearchEntry[] => {
  const needle = query.trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter((entry) => {
    switch (entry.kind) {
      case 'station':
        return haystack(entry.station).includes(needle);
      case 'find':
        return `${entry.find.track} ${entry.find.stationName}`.toLowerCase().includes(needle);
      case 'playlist':
        return entry.collection.name.toLowerCase().includes(needle);
    }
  });
};

// Emptiness is a statement about the saved objects, not about which of them
// resolve to a cached station. In particular, an unresolved follow or an empty
// playlist still means the listener has something in their library.
export const hasPersonalLibraryObjects = ({
  favorites,
  recent,
  collections,
  followedStations,
  trackHistory
}: PersonalLibraryObjectsInput): boolean =>
  favorites.length > 0 || recent.length > 0 || collections.length > 0 ||
  followedStations.length > 0 || trackHistory.length > 0;
