import type { StationLite } from '../types';
import { formatLocalizedStationTags } from './musicShowcaseFilter';
import { stationGenreFamily, stationGenreSlug, type GenreFamily } from './stationGenre';

const normalizeNameKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const dedupeEligible = (pool: readonly StationLite[], excludeId?: string): StationLite[] => {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const out: StationLite[] = [];
  for (const station of pool) {
    if (!station?.stationuuid) continue;
    if (excludeId && station.stationuuid === excludeId) continue;
    if (station.lastcheckok === 0) continue;
    if (seenIds.has(station.stationuuid)) continue;
    const nameKey = normalizeNameKey(station.name || '');
    if (nameKey && seenNames.has(nameKey)) continue;
    seenIds.add(station.stationuuid);
    if (nameKey) seenNames.add(nameKey);
    out.push(station);
  }
  return out;
};

const countryKey = (station: StationLite): string =>
  (station.country || '').trim().toLowerCase() || '__unknown__';

const familyKey = (station: StationLite): GenreFamily | 'other' =>
  stationGenreFamily(station) ?? 'other';

// Builds a deterministic sequence of stations organized into diversity waves so
// every consecutive slice of `count` maximizes distinct genre families and
// distinct countries (never 3 pop or 3 jazz rows when other options exist).
const buildDiversityWaves = (stations: readonly StationLite[]): StationLite[] => {
  const remaining = [...stations];
  const ordered: StationLite[] = [];

  while (remaining.length > 0) {
    const waveFamilies = new Set<string>();
    const waveCountries = new Set<string>();

    // Pass 1: new family AND new country
    for (let i = 0; i < remaining.length; ) {
      const s = remaining[i]!;
      const f = familyKey(s);
      const c = countryKey(s);
      if (!waveFamilies.has(f) && !waveCountries.has(c)) {
        ordered.push(s);
        waveFamilies.add(f);
        waveCountries.add(c);
        remaining.splice(i, 1);
      } else {
        i += 1;
      }
    }

    // Pass 2: new family (allow repeating country)
    for (let i = 0; i < remaining.length; ) {
      const s = remaining[i]!;
      const f = familyKey(s);
      if (!waveFamilies.has(f)) {
        ordered.push(s);
        waveFamilies.add(f);
        waveCountries.add(countryKey(s));
        remaining.splice(i, 1);
      } else {
        i += 1;
      }
    }

    // If a wave somehow stalled (every remaining item shares a family already
    // emitted in this wave), take the next remaining item to guarantee progress.
    if (remaining.length > 0 && waveFamilies.size === 0) {
      ordered.push(remaining.shift()!);
    }
  }

  return ordered;
};

export type PickHomeTrioInput = {
  pool: readonly StationLite[];
  excludeId?: string;
  offset?: number;
  favorites?: readonly StationLite[];
  playbackHistory?: readonly StationLite[];
  count?: number;
};

export function pickHomeTrio({
  pool,
  excludeId,
  offset = 0,
  favorites = [],
  playbackHistory = [],
  count = 3
}: PickHomeTrioInput): StationLite[] {
  const eligible = dedupeEligible(pool, excludeId);
  if (eligible.length === 0 || count <= 0) return [];
  if (eligible.length <= count) return eligible;

  const isReturning = favorites.length > 0 || playbackHistory.length > 0;
  const normalizedOffset = ((Math.floor(offset) % eligible.length) + eligible.length) % eligible.length;

  // First page for a returning listener:
  //   slot 1 = familiar family (not already playing)
  //   slot 2 = different family
  //   slot 3 = unexplored family (when available)
  if (isReturning && normalizedOffset === 0 && count >= 3) {
    const familiarFamilies = new Set<string>();
    for (const s of [...favorites, ...playbackHistory]) {
      const f = stationGenreFamily(s);
      if (f) familiarFamilies.add(f);
    }

    const chosen: StationLite[] = [];
    const chosenIds = new Set<string>();
    const chosenFamilies = new Set<string>();
    const chosenCountries = new Set<string>();

    const take = (predicate: (s: StationLite) => boolean) => {
      const hit = eligible.find((s) => !chosenIds.has(s.stationuuid) && predicate(s));
      if (!hit) return false;
      chosen.push(hit);
      chosenIds.add(hit.stationuuid);
      chosenFamilies.add(familyKey(hit));
      chosenCountries.add(countryKey(hit));
      return true;
    };

    // Slot 1: familiar family
    if (familiarFamilies.size > 0) {
      take((s) => familiarFamilies.has(familyKey(s)));
    }
    // Slot 2: distinct family & country from slot 1
    take((s) => !chosenFamilies.has(familyKey(s)) && !chosenCountries.has(countryKey(s))) ||
      take((s) => !chosenFamilies.has(familyKey(s))) ||
      take(() => true);
    // Slot 3: unexplored family if available, else distinct family
    take((s) => !familiarFamilies.has(familyKey(s)) && !chosenFamilies.has(familyKey(s)) && !chosenCountries.has(countryKey(s))) ||
      take((s) => !familiarFamilies.has(familyKey(s)) && !chosenFamilies.has(familyKey(s))) ||
      take((s) => !chosenFamilies.has(familyKey(s))) ||
      take(() => true);

    while (chosen.length < count && chosen.length < eligible.length) {
      if (!take((s) => !chosenFamilies.has(familyKey(s)))) take(() => true);
    }
    return chosen.slice(0, count);
  }

  const ordered = buildDiversityWaves(eligible);
  const start = (normalizedOffset * count) % ordered.length;
  const slice: StationLite[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < ordered.length && slice.length < count; i += 1) {
    const candidate = ordered[(start + i) % ordered.length]!;
    if (usedIds.has(candidate.stationuuid)) continue;
    usedIds.add(candidate.stationuuid);
    slice.push(candidate);
  }

  return slice;
}

// Always returns the exact recognizable genre (e.g. «Диско», «Фанк», «Драм-н-бейс»),
// never collapsing disco/funk/soul into «Джаз» via the coarse map-dot family.
export const exactStationGenreLabel = (
  station: StationLite,
  t: (key: string) => string,
  locale: string
): string => {
  const slug = stationGenreSlug(station);
  if (slug) {
    const translated = t(`genre.${slug}`);
    if (translated && translated !== `genre.${slug}`) return translated;
  }
  return formatLocalizedStationTags(station.tags, locale, 1, station.name)[0] ?? '';
};
