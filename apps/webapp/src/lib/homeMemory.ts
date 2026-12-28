import type { TrackHistoryItem } from '../state/radio/types';
import type { StationLite } from '../types';
import { countryCodeOf, localizedCountry } from './countryName';

const MS_PER_DAY = 86_400_000;

export type HomeMemory = {
  find: TrackHistoryItem;
  station: StationLite | null;
  stationFindCount: number;
  countryCode: string | null;
  flagEmoji: string;
  placeLabel: string;
  countryLabel: string;
  ageKind: 'days' | 'yesterday' | 'today' | 'unknown';
  daysAgo: number | null;
  seed: number;
};

export const countryFlagEmoji = (countryCode?: string | null): string => {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(
    0x1f1e6 + code.charCodeAt(0) - 65,
    0x1f1e6 + code.charCodeAt(1) - 65
  );
};

const fnv1a = (value: string): number => {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const localMidnight = (ms: number): number => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

const computeDaysAgo = (timestamp: number, nowMs: number): number | null => {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return null;
  const diff = Math.floor((localMidnight(nowMs) - localMidnight(timestamp)) / MS_PER_DAY);
  return Math.max(0, diff);
};

export type PickHomeMemoryInput = {
  trackHistory: TrackHistoryItem[];
  knownStations: StationLite[];
  sessionSeed: number;
  now?: number;
  locale: string;
};

/**
 * Picks a real listener memory from trackHistory for Home's «Remember where you found this?» card.
 * Never invents place, flag, age, or station count.
 */
export const pickHomeMemory = ({
  trackHistory,
  knownStations,
  sessionSeed,
  now = Date.now(),
  locale
}: PickHomeMemoryInput): HomeMemory | null => {
  const valid = trackHistory.filter(
    (item) => Boolean(item && item.track?.trim() && item.stationId?.trim())
  );
  if (valid.length === 0) return null;

  const countByStation = new Map<string, number>();
  for (const item of valid) {
    countByStation.set(item.stationId, (countByStation.get(item.stationId) ?? 0) + 1);
  }

  const stationMap = new Map<string, StationLite>();
  for (const station of knownStations) {
    if (station?.stationuuid) stationMap.set(station.stationuuid, station);
  }

  const scored = valid.map((find) => {
    const station = stationMap.get(find.stationId) ?? null;
    const stationFindCount = countByStation.get(find.stationId) ?? 1;
    const daysAgo = computeDaysAgo(find.timestamp, now);

    let score = 0;
    if (daysAgo !== null && daysAgo >= 2) {
      // Peak nostalgia window: 2 to 120 days ago.
      score += daysAgo <= 120 ? 100 : 88;
    } else if (daysAgo === 1) {
      score += 60;
    } else if (daysAgo === 0) {
      score += 20;
    } else {
      score += 10;
    }

    if (stationFindCount >= 2) {
      score += Math.min(24, 6 + stationFindCount * 2);
    }

    const hasState = Boolean(station?.state?.trim());
    const hasCountry = Boolean(station?.country?.trim());
    if (hasCountry) score += 10;
    if (hasState) score += 6;

    const rotation = fnv1a(`${sessionSeed}:${find.id}`) % 1000;
    return { find, station, stationFindCount, daysAgo, score, rotation };
  });

  scored.sort((a, b) => b.score - a.score || a.rotation - b.rotation);
  const topScore = scored[0]!.score;
  const topBand = scored.filter((entry) => entry.score >= topScore - 16);
  const picked = topBand[Math.abs(Math.floor(sessionSeed)) % topBand.length] ?? scored[0]!;

  const station = picked.station;
  const rawCountry = station?.country?.trim() || '';
  const countryCode = station ? countryCodeOf(station) : null;
  const countryLabel = rawCountry && station ? localizedCountry(station, locale) : '';
  const rawState = station?.state?.trim() || '';
  const stateDiffersFromCountry =
    Boolean(rawState) &&
    rawState.toLocaleLowerCase() !== rawCountry.toLocaleLowerCase() &&
    rawState.toLocaleLowerCase() !== countryLabel.toLocaleLowerCase();
  const placeLabel = stateDiffersFromCountry ? rawState : countryLabel;

  const ageKind: HomeMemory['ageKind'] =
    picked.daysAgo === null
      ? 'unknown'
      : picked.daysAgo >= 2
        ? 'days'
        : picked.daysAgo === 1
          ? 'yesterday'
          : 'today';

  return {
    find: picked.find,
    station,
    stationFindCount: picked.stationFindCount,
    countryCode,
    flagEmoji: countryFlagEmoji(countryCode),
    placeLabel,
    countryLabel,
    ageKind,
    daysAgo: picked.daysAgo,
    seed: fnv1a(`${picked.find.stationId}:${picked.find.track}`)
  };
};
