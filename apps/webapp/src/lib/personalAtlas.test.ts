import { describe, expect, it } from 'vitest';
import { buildPersonalAtlas, personalAtlasPoints } from './personalAtlas';
import { finitePoints } from './globeExplorer';
import type { TrackHistoryItem } from '../state/radio/types';

const find = (id: string, stationId: string): TrackHistoryItem => ({
  id, stationId, stationName: `Source ${stationId}`, track: `Track ${id}`, timestamp: 1_800_000_000_000
});

describe('personal atlas', () => {
  it('joins saved finds to their already-loaded locations and returns one map point per source', () => {
    const points = finitePoints([
      { id: 'radio-a', name: 'A', country: 'Japan', lat: 35.6, lon: 139.7 },
      { id: 'radio-b', name: 'B', country: 'France', lat: 48.8, lon: 2.3 }
    ]);
    const entries = buildPersonalAtlas([find('one', 'radio-a'), find('two', 'radio-a'), find('three', 'radio-b')], new Map(points.map((point) => [point.id, point])), new Map());

    expect(entries[0]).toMatchObject({ country: 'Japan', point: { id: 'radio-a', lat: 35.6, lon: 139.7 } });
    expect(personalAtlasPoints(entries).map(({ id }) => id)).toEqual(['radio-a', 'radio-b']);
  });

  it('keeps a saved find visible when its source has no real finite point', () => {
    const points = finitePoints([{ id: 'no-geo', name: 'No Geo', country: 'Mongolia' }]);
    const entries = buildPersonalAtlas([find('kept', 'no-geo')], new Map(points.map((point) => [point.id, point])), new Map(), new Map([['no-geo', 'Mongolia']]));

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ find: { id: 'kept' }, country: 'Mongolia', point: null });
    expect(personalAtlasPoints(entries)).toEqual([]);
  });

  it('returns a friendly-empty-state input for a listener with no saved finds', () => {
    expect(buildPersonalAtlas([], new Map(), new Map())).toEqual([]);
  });
});
