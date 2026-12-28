import type { TrackHistoryItem } from '../state/radio/types';
import type { StationLite } from '../types';
import type { ExplorerPoint } from './globeExplorer';

export type PersonalAtlasEntry = {
  find: TrackHistoryItem;
  point: ExplorerPoint | null;
  country: string;
};

/** Join private saved finds to already-loaded public geography; never geocode a find. */
export const buildPersonalAtlas = (
  finds: TrackHistoryItem[],
  pointsById: ReadonlyMap<string, ExplorerPoint>,
  stations: ReadonlyMap<string, StationLite>,
  unlocatedCountryById: ReadonlyMap<string, string> = new Map()
): PersonalAtlasEntry[] => {
  return finds.map((find) => {
    const point = pointsById.get(find.stationId) || null;
    const station = stations.get(find.stationId);
    return { find, point, country: point?.country || station?.country || unlocatedCountryById.get(find.stationId) || '' };
  });
};

export const personalAtlasPoints = (entries: PersonalAtlasEntry[]): ExplorerPoint[] => {
  const seen = new Set<string>();
  return entries.flatMap(({ point }) => {
    if (!point || seen.has(point.id)) return [];
    seen.add(point.id);
    return [point];
  });
};
