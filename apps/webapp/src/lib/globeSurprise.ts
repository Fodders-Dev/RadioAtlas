import type { ExplorerPoint, LatLon } from './globeExplorer';
import { angularDistanceDeg, solarElevationDeg } from './solarTerminator';

export type PickSurpriseInput = {
  points: ExplorerPoint[];
  visitedCountries: ReadonlySet<string>;
  excludeIds?: ReadonlySet<string>;
  currentCenter?: LatLon | null;
  now?: Date;
  rng?: () => number;
};

/**
 * Picks an unfamiliar, geographically distant destination on the globe.
 * Prefers unvisited countries >= 35° away, with a slight nudge toward the
 * night/twilight side so night Earth exploration shines. Never starts audio.
 */
export const pickSurpriseDestination = ({
  points,
  visitedCountries,
  excludeIds,
  currentCenter,
  now = new Date(),
  rng = Math.random
}: PickSurpriseInput): ExplorerPoint | null => {
  if (points.length === 0) return null;

  const notExcluded = points.filter((p) => !excludeIds?.has(p.id));
  const pool = notExcluded.length > 0 ? notExcluded : points;

  const unfamiliar = pool.filter((p) => p.country && !visitedCountries.has(p.country));
  const farUnfamiliar = currentCenter
    ? unfamiliar.filter((p) => angularDistanceDeg(currentCenter, p) >= 35)
    : unfamiliar;

  const tier =
    farUnfamiliar.length > 0
      ? farUnfamiliar
      : unfamiliar.length > 0
        ? unfamiliar
        : pool;

  const weights = tier.map((point) => {
    let w = 1;
    if (point.cityLocation?.name || point.state?.trim()) w *= 1.35;
    if (point.genre) w *= 1.15;
    if (solarElevationDeg(point.lat, point.lon, now) < 0) w *= 1.4;
    return w;
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const draw = Math.max(0, Math.min(0.999999, rng())) * totalWeight;
  let acc = 0;
  for (let i = 0; i < tier.length; i += 1) {
    acc += weights[i]!;
    if (draw < acc) return tier[i]!;
  }
  return tier[tier.length - 1] ?? null;
};
