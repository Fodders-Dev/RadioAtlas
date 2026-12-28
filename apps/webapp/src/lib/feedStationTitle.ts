import { normalizeStationName } from './stationUtils';

// Some catalog rows repeat the same broadcast frequency verbatim at the join
// (for example, "LA KEBUENA 105.9 FM105.9 FM"). Remove only that exact adjacent
// duplicate; frequencies elsewhere remain part of the station's identity.
export const normalizeFeedStationTitle = (name?: string | null): string =>
  normalizeStationName(name).replace(/\b(\d{2,3}(?:\.\d{1,2})?\s*fm)\s*\1\b/gi, '$1');
