import { describe, expect, it } from 'vitest';
import { pickSurpriseDestination } from './globeSurprise';
import type { ExplorerPoint } from './globeExplorer';

const pt = (id: string, country: string, lat: number, lon: number, state = ''): ExplorerPoint => ({
  id,
  name: `Radio ${id}`,
  country,
  state,
  lat,
  lon,
  genre: 'jazz'
});

describe('globeSurprise', () => {
  const world = [
    pt('fr-1', 'France', 48.86, 2.35, 'Paris'),
    pt('de-1', 'Germany', 52.52, 13.4, 'Berlin'),
    pt('jp-1', 'Japan', 35.68, 139.65, 'Tokyo'),
    pt('br-1', 'Brazil', -23.55, -46.63, 'São Paulo')
  ];

  it('returns null on an empty pool', () => {
    expect(pickSurpriseDestination({ points: [], visitedCountries: new Set() })).toBeNull();
  });

  it('prefers unfamiliar and geographically distant countries', () => {
    const picked = pickSurpriseDestination({
      points: world,
      visitedCountries: new Set(['France']),
      excludeIds: new Set(['fr-1']),
      currentCenter: { lat: 48.86, lon: 2.35 },
      rng: () => 0.1
    });
    expect(picked).not.toBeNull();
    expect(['Japan', 'Brazil']).toContain(picked?.country);
  });

  it('falls back cleanly when all countries have been visited', () => {
    const picked = pickSurpriseDestination({
      points: world,
      visitedCountries: new Set(['France', 'Germany', 'Japan', 'Brazil']),
      excludeIds: new Set(['fr-1']),
      rng: () => 0.5
    });
    expect(picked).not.toBeNull();
    expect(picked?.id).not.toBe('fr-1');
  });

  it('handles a single-point pool without crashing', () => {
    const picked = pickSurpriseDestination({
      points: [world[0]!],
      visitedCountries: new Set(['France']),
      excludeIds: new Set(['fr-1'])
    });
    expect(picked?.id).toBe('fr-1');
  });
});
