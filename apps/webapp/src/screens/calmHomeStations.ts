import type { StationLite } from '../types';
import { countryCodeOf } from '../lib/countryName';
import { canonicalHomeCountryCode } from '../lib/homeAtlas';

export type CalmCountryDeck = {
  key: string;
  country: string;
  countrycode: string;
  stations: StationLite[];
};

const countryKey = (station: StationLite): string => {
  const rawCode = countryCodeOf(station);
  const code = canonicalHomeCountryCode(rawCode);
  if (code) return `country:${code}`;
  const name = station.country.trim().toLocaleLowerCase();
  return name ? `name:${name}` : '';
};

export const calmCountryDeckKey = countryKey;

const hasPlayableUrl = (station: StationLite) => {
  const value = station.url_resolved?.trim();
  if (!value) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
};

// This receives Home's already frozen, recommendation-filtered public pool.
// Country decks are snapshots of that pool, not a new catalogue request.
export const buildCalmCountryDecks = (pool: StationLite[]): CalmCountryDeck[] => {
  const groups = new Map<string, CalmCountryDeck>();
  const seen = new Set<string>();
  for (const station of pool) {
    if (seen.has(station.stationuuid) || station.lastcheckok === 0 || !hasPlayableUrl(station)) continue;
    seen.add(station.stationuuid);
    const key = countryKey(station);
    if (!key) continue;
    let group = groups.get(key);
    if (!group) {
      const rawCode = countryCodeOf(station) || '';
      group = { key, country: station.country.trim(), countrycode: canonicalHomeCountryCode(rawCode) ?? '', stations: [] };
      if (!group.country) continue;
      groups.set(key, group);
    }
    group.stations.push(station);
  }
  return [...groups.values()];
};

// The frozen pool order gives the quick country switch a stable, repeatable
// sequence. It skips the active country and wraps only on explicit invocation.
export const nextCalmCountryDeck = (
  decks: CalmCountryDeck[],
  activeStation: StationLite | null
): CalmCountryDeck | null => {
  if (decks.length < 2) return null;
  const activeKey = activeStation ? countryKey(activeStation) : '';
  const activeIndex = decks.findIndex((deck) => deck.key === activeKey);
  for (let offset = 1; offset <= decks.length; offset += 1) {
    const deck = decks[(activeIndex + offset + decks.length) % decks.length];
    if (deck.key !== activeKey && deck.stations.length) return deck;
  }
  return null;
};

/**
 * Interleaves Home's frozen showcase pool by country while preserving `pool[0]`
 * (the Golden Start hero station) and the relative quality order within each
 * country bucket. Rotating the hero's own country bucket to the end of each
 * round prevents a single country (e.g. 6 Cyprus stations) from monopolizing
 * the first visible page of «Эфиры сейчас».
 */
export const diversifyCalmPoolByCountry = (pool: StationLite[]): StationLite[] => {
  if (pool.length <= 2) return pool;
  const lead = pool[0]!;
  const leadCountry = countryKey(lead);
  const buckets = new Map<string, StationLite[]>();

  for (let i = 1; i < pool.length; i += 1) {
    const item = pool[i]!;
    const key = countryKey(item) || `unknown:${item.stationuuid}`;
    const existing = buckets.get(key);
    if (existing) existing.push(item);
    else buckets.set(key, [item]);
  }

  if (buckets.size <= 1) return pool;

  const orderedKeys = [...buckets.keys()];
  if (leadCountry && buckets.has(leadCountry)) {
    const idx = orderedKeys.indexOf(leadCountry);
    if (idx >= 0) {
      orderedKeys.splice(idx, 1);
      orderedKeys.push(leadCountry);
    }
  }

  const cursors = new Map<string, number>(orderedKeys.map((key) => [key, 0]));
  const result: StationLite[] = [lead];
  let remaining = pool.length - 1;

  while (remaining > 0) {
    for (const key of orderedKeys) {
      const list = buckets.get(key)!;
      const cursor = cursors.get(key)!;
      if (cursor < list.length) {
        result.push(list[cursor]!);
        cursors.set(key, cursor + 1);
        remaining -= 1;
      }
    }
  }

  return result;
};
