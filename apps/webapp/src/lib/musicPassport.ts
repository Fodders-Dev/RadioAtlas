import type { TrackHistoryItem } from '../state/radio/types';
import type { StationLite } from '../types';
import { countryCodeOf, localizedCountry } from './countryName';
import { countryFlagEmoji } from './homeMemory';

export type PassportStyleId =
  | 'paper'
  | 'night-earth'
  | 'vinyl-gold'
  | 'aurora-ink'
  | 'obi-strip'
  | 'air-mail'
  | 'brass-atlas';

export type PassportStyleMeta = {
  id: PassportStyleId;
  collector: boolean;
  labelKey:
    | 'passport.styles.paper'
    | 'passport.styles.nightEarth'
    | 'passport.styles.vinylGold'
    | 'passport.styles.auroraInk'
    | 'passport.styles.obiStrip'
    | 'passport.styles.airMail'
    | 'passport.styles.brassAtlas';
};

export const PASSPORT_STYLES: ReadonlyArray<PassportStyleMeta> = [
  { id: 'paper', collector: false, labelKey: 'passport.styles.paper' },
  { id: 'night-earth', collector: false, labelKey: 'passport.styles.nightEarth' },
  { id: 'vinyl-gold', collector: false, labelKey: 'passport.styles.vinylGold' },
  { id: 'aurora-ink', collector: false, labelKey: 'passport.styles.auroraInk' },
  { id: 'obi-strip', collector: true, labelKey: 'passport.styles.obiStrip' },
  { id: 'air-mail', collector: true, labelKey: 'passport.styles.airMail' },
  { id: 'brass-atlas', collector: true, labelKey: 'passport.styles.brassAtlas' }
];

export const PASSPORT_STYLE_STORAGE_KEY = 'radio:passport-style:v1';

const isPassportStyleId = (value: unknown): value is PassportStyleId =>
  value === 'paper' ||
  value === 'night-earth' ||
  value === 'vinyl-gold' ||
  value === 'aurora-ink' ||
  value === 'obi-strip' ||
  value === 'air-mail' ||
  value === 'brass-atlas';

export const readPassportStyle = (): PassportStyleId => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'paper';
    const raw = window.localStorage.getItem(PASSPORT_STYLE_STORAGE_KEY);
    return isPassportStyleId(raw) ? raw : 'paper';
  } catch {
    return 'paper';
  }
};

export const savePassportStyle = (style: PassportStyleId): void => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PASSPORT_STYLE_STORAGE_KEY, style);
  } catch {
    // Ignore storage quota/privacy mode failures.
  }
};

export type PassportRoutePoint = {
  lat: number;
  lon: number;
  label: string;
  countryCode: string | null;
  findCount: number;
};

export type PassportMonthCountry = {
  country: string;
  countryLabel: string;
  countryCode: string | null;
  flagEmoji: string;
  findCount: number;
};

export type PassportCountryStamp = {
  country: string;
  countryLabel: string;
  countryCode: string | null;
  flagEmoji: string;
  cities: string[];
  findCount: number;
  stationCount: number;
  lastTimestamp: number;
};

export type PassportTopStation = {
  stationId: string;
  stationName: string;
  station: StationLite | null;
  countryLabel: string;
  flagEmoji: string;
  findCount: number;
  latestTrack: string;
};

export type PassportMonthRecap = {
  key: string;
  label: string;
  findCount: number;
  countryCount: number;
  cityCount: number;
  topStationName: string;
  topTrack: string;
  countries: string[];
  countryStamps: PassportMonthCountry[];
  routePoints: PassportRoutePoint[];
};

export type MusicPassportSummary = {
  totalFinds: number;
  countries: PassportCountryStamp[];
  uniqueCityCount: number;
  topStations: PassportTopStation[];
  months: PassportMonthRecap[];
  routePoints: PassportRoutePoint[];
  serialCode: string;
  firstFindAt: number | null;
  lastFindAt: number | null;
};

export type BuildMusicPassportInput = {
  trackHistory: TrackHistoryItem[];
  knownStations: StationLite[];
  favorites?: StationLite[];
  recent?: StationLite[];
  locale: string;
};

const monthKeyOf = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const formatMonthLabel = (year: number, monthIndex: number, locale: string): string => {
  try {
    const label = new Date(year, monthIndex, 1).toLocaleDateString(locale, {
      month: 'long',
      year: 'numeric'
    });
    return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
  } catch {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  }
};

const hasValidCoords = (station: StationLite | null): station is StationLite & { geo_lat: number; geo_long: number } =>
  Boolean(
    station &&
    typeof station.geo_lat === 'number' &&
    typeof station.geo_long === 'number' &&
    Number.isFinite(station.geo_lat) &&
    Number.isFinite(station.geo_long) &&
    Math.abs(station.geo_lat) <= 90 &&
    Math.abs(station.geo_long) <= 180 &&
    !(Math.abs(station.geo_lat) < 0.0001 && Math.abs(station.geo_long) < 0.0001)
  );

const buildRoutePoints = (
  entries: ReadonlyArray<{ lat: number; lon: number; label: string; countryCode: string | null; findCount: number; firstTs: number }>
): PassportRoutePoint[] =>
  [...entries]
    .sort((a, b) => a.firstTs - b.firstTs)
    .slice(-16)
    .map(({ lat, lon, label, countryCode, findCount }) => ({ lat, lon, label, countryCode, findCount }));

const buildSerialCode = (totalFinds: number, topCode: string | null, firstFindAt: number | null): string => {
  const year = firstFindAt ? String(new Date(firstFindAt).getFullYear()).slice(-2) : '26';
  const count = String(totalFinds).padStart(2, '0').slice(-3);
  const code = topCode && /^[A-Z]{2}$/.test(topCode) ? topCode : 'WL';
  return `RA-${year} · ${count}${code}`;
};

export const formatPassportStatLabel = (
  kind: 'countries' | 'cities' | 'finds',
  count: number,
  locale: string
): string => {
  const isRu = locale.toLowerCase().startsWith('ru');
  if (isRu) {
    let cat: Intl.LDMLPluralRule = 'other';
    try {
      cat = new Intl.PluralRules('ru').select(count);
    } catch {
      cat = count === 1 ? 'one' : 'many';
    }
    if (kind === 'countries') return cat === 'one' ? 'страна' : cat === 'few' ? 'страны' : 'стран';
    if (kind === 'cities') return cat === 'one' ? 'город' : cat === 'few' ? 'города' : 'городов';
    return cat === 'one' ? 'находка' : cat === 'few' ? 'находки' : 'находок';
  }
  const singular = count === 1;
  if (kind === 'countries') return singular ? 'country' : 'countries';
  if (kind === 'cities') return singular ? 'city' : 'cities';
  return singular ? 'find' : 'finds';
};

export const buildMusicPassport = ({
  trackHistory,
  knownStations,
  favorites = [],
  recent = [],
  locale
}: BuildMusicPassportInput): MusicPassportSummary => {
  const valid = trackHistory.filter(
    (item) => Boolean(item && item.track?.trim() && item.stationId?.trim())
  );
  if (valid.length === 0) {
    return {
      totalFinds: 0,
      countries: [],
      uniqueCityCount: 0,
      topStations: [],
      months: [],
      routePoints: [],
      serialCode: 'RA-26 · 00WL',
      firstFindAt: null,
      lastFindAt: null
    };
  }

  const stationMap = new Map<string, StationLite>();
  for (const s of [...knownStations, ...favorites, ...recent]) {
    if (s?.stationuuid && !stationMap.has(s.stationuuid)) {
      stationMap.set(s.stationuuid, s);
    }
  }

  type CountryAcc = {
    country: string;
    countryLabel: string;
    countryCode: string | null;
    flagEmoji: string;
    cities: Set<string>;
    stations: Set<string>;
    findCount: number;
    lastTimestamp: number;
  };
  type StationAcc = {
    stationId: string;
    stationName: string;
    station: StationLite | null;
    countryLabel: string;
    flagEmoji: string;
    findCount: number;
    latestTrack: string;
    latestTimestamp: number;
  };
  type RouteAcc = {
    lat: number;
    lon: number;
    label: string;
    countryCode: string | null;
    findCount: number;
    firstTs: number;
  };
  type MonthAcc = {
    key: string;
    year: number;
    monthIndex: number;
    findCount: number;
    cities: Set<string>;
    countries: Map<string, PassportMonthCountry>;
    routeMap: Map<string, RouteAcc>;
    stationCounts: Map<string, number>;
    topTrack: string;
    latestTimestamp: number;
  };

  const countryMap = new Map<string, CountryAcc>();
  const stationAccMap = new Map<string, StationAcc>();
  const monthMap = new Map<string, MonthAcc>();
  const globalCities = new Set<string>();
  const globalRouteMap = new Map<string, RouteAcc>();

  let firstFindAt: number | null = null;
  let lastFindAt: number | null = null;

  for (const find of valid) {
    const station = stationMap.get(find.stationId) ?? null;
    const rawCountry = station?.country?.trim() || '';
    const countryCode = station ? countryCodeOf(station) : null;
    const flagEmoji = countryFlagEmoji(countryCode);
    const countryLabel = rawCountry && station ? localizedCountry(station, locale) : '';
    const rawState = station?.state?.trim() || '';
    const city =
      rawState &&
      rawState.toLocaleLowerCase() !== rawCountry.toLocaleLowerCase() &&
      rawState.toLocaleLowerCase() !== countryLabel.toLocaleLowerCase()
        ? rawState
        : '';

    const validTs = Number.isFinite(find.timestamp) && find.timestamp > 0;
    const ts = validTs ? find.timestamp : 0;
    if (validTs) {
      if (firstFindAt === null || ts < firstFindAt) firstFindAt = ts;
      if (lastFindAt === null || ts > lastFindAt) lastFindAt = ts;
    }

    const cityKey = city && rawCountry ? `${rawCountry}::${city.toLocaleLowerCase()}` : '';
    if (cityKey) globalCities.add(cityKey);

    let routeCoord: { key: string; lat: number; lon: number; label: string } | null = null;
    if (hasValidCoords(station)) {
      const rLat = Math.round(station.geo_lat * 10) / 10;
      const rLon = Math.round(station.geo_long * 10) / 10;
      routeCoord = {
        key: `${rLat}:${rLon}`,
        lat: station.geo_lat,
        lon: station.geo_long,
        label: city || countryLabel || find.stationName
      };
      const existingRoute = globalRouteMap.get(routeCoord.key);
      if (existingRoute) {
        existingRoute.findCount += 1;
        if (ts > 0 && (existingRoute.firstTs === 0 || ts < existingRoute.firstTs)) {
          existingRoute.firstTs = ts;
        }
      } else {
        globalRouteMap.set(routeCoord.key, {
          lat: routeCoord.lat,
          lon: routeCoord.lon,
          label: routeCoord.label,
          countryCode,
          findCount: 1,
          firstTs: ts
        });
      }
    }

    if (rawCountry) {
      const existing = countryMap.get(rawCountry);
      if (existing) {
        existing.findCount += 1;
        existing.stations.add(find.stationId);
        if (city) existing.cities.add(city);
        if (ts > existing.lastTimestamp) existing.lastTimestamp = ts;
      } else {
        const cities = new Set<string>();
        if (city) cities.add(city);
        countryMap.set(rawCountry, {
          country: rawCountry,
          countryLabel: countryLabel || rawCountry,
          countryCode,
          flagEmoji,
          cities,
          stations: new Set([find.stationId]),
          findCount: 1,
          lastTimestamp: ts
        });
      }
    }

    const stAcc = stationAccMap.get(find.stationId);
    if (stAcc) {
      stAcc.findCount += 1;
      if (ts >= stAcc.latestTimestamp) {
        stAcc.latestTimestamp = ts;
        stAcc.latestTrack = find.track;
      }
    } else {
      stationAccMap.set(find.stationId, {
        stationId: find.stationId,
        stationName: find.stationName || station?.name || find.stationId,
        station,
        countryLabel,
        flagEmoji,
        findCount: 1,
        latestTrack: find.track,
        latestTimestamp: ts
      });
    }

    if (validTs) {
      const d = new Date(ts);
      if (Number.isFinite(d.getTime())) {
        const key = monthKeyOf(d);
        let month = monthMap.get(key);
        const sName = find.stationName || station?.name || find.stationId;
        if (!month) {
          month = {
            key,
            year: d.getFullYear(),
            monthIndex: d.getMonth(),
            findCount: 0,
            cities: new Set(),
            countries: new Map(),
            routeMap: new Map(),
            stationCounts: new Map(),
            topTrack: find.track,
            latestTimestamp: ts
          };
          monthMap.set(key, month);
        }
        month.findCount += 1;
        if (cityKey) month.cities.add(cityKey);
        if (rawCountry) {
          const prevCountry = month.countries.get(rawCountry);
          if (prevCountry) prevCountry.findCount += 1;
          else {
            month.countries.set(rawCountry, {
              country: rawCountry,
              countryLabel: countryLabel || rawCountry,
              countryCode,
              flagEmoji,
              findCount: 1
            });
          }
        }
        if (routeCoord) {
          const prevRoute = month.routeMap.get(routeCoord.key);
          if (prevRoute) {
            prevRoute.findCount += 1;
            if (ts < prevRoute.firstTs) prevRoute.firstTs = ts;
          } else {
            month.routeMap.set(routeCoord.key, {
              lat: routeCoord.lat,
              lon: routeCoord.lon,
              label: routeCoord.label,
              countryCode,
              findCount: 1,
              firstTs: ts
            });
          }
        }
        month.stationCounts.set(sName, (month.stationCounts.get(sName) ?? 0) + 1);
        if (ts >= month.latestTimestamp) {
          month.latestTimestamp = ts;
          month.topTrack = find.track;
        }
      }
    }
  }

  const countries: PassportCountryStamp[] = [...countryMap.values()]
    .map((c) => ({
      country: c.country,
      countryLabel: c.countryLabel,
      countryCode: c.countryCode,
      flagEmoji: c.flagEmoji,
      cities: [...c.cities].sort((a, b) => a.localeCompare(b, locale)),
      findCount: c.findCount,
      stationCount: c.stations.size,
      lastTimestamp: c.lastTimestamp
    }))
    .sort((a, b) => b.findCount - a.findCount || b.lastTimestamp - a.lastTimestamp);

  const topStations: PassportTopStation[] = [...stationAccMap.values()]
    .sort((a, b) => b.findCount - a.findCount || b.latestTimestamp - a.latestTimestamp)
    .slice(0, 5)
    .map(({ latestTimestamp: _ts, ...rest }) => rest);

  const months: PassportMonthRecap[] = [...monthMap.values()]
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((m) => {
      const topStationName =
        [...m.stationCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
      const countryStamps = [...m.countries.values()].sort(
        (a, b) => b.findCount - a.findCount || a.countryLabel.localeCompare(b.countryLabel, locale)
      );
      return {
        key: m.key,
        label: formatMonthLabel(m.year, m.monthIndex, locale),
        findCount: m.findCount,
        countryCount: countryStamps.length,
        cityCount: m.cities.size,
        topStationName,
        topTrack: m.topTrack,
        countries: countryStamps.map((c) => c.countryLabel),
        countryStamps,
        routePoints: buildRoutePoints([...m.routeMap.values()])
      };
    });

  return {
    totalFinds: valid.length,
    countries,
    uniqueCityCount: globalCities.size,
    topStations,
    months,
    routePoints: buildRoutePoints([...globalRouteMap.values()]),
    serialCode: buildSerialCode(valid.length, countries[0]?.countryCode ?? null, firstFindAt),
    firstFindAt,
    lastFindAt
  };
};

export const formatPassportShareText = (
  passport: MusicPassportSummary,
  selectedMonth: PassportMonthRecap | null,
  locale: string
): string => {
  const isRu = locale.toLowerCase().startsWith('ru');
  if (passport.totalFinds === 0) {
    return isRu
      ? 'Мой музыкальный паспорт в RadioAtlas — начинаю собирать находки со всего мира.'
      : 'My RadioAtlas musical passport — starting to collect finds from around the world.';
  }
  const topStation = selectedMonth?.topStationName || passport.topStations[0]?.stationName || '';
  const topTrack = selectedMonth?.topTrack || passport.topStations[0]?.latestTrack || '';
  // STRICTLY scope flags to the selected month when one is active.
  const flagsSource = selectedMonth ? selectedMonth.countryStamps : passport.countries;
  const flags = flagsSource.slice(0, 5).map((c) => c.flagEmoji).filter(Boolean).join(' ');

  const scope = selectedMonth ? ` (${selectedMonth.label})` : '';
  const finds = selectedMonth ? selectedMonth.findCount : passport.totalFinds;
  const countries = selectedMonth ? selectedMonth.countryCount : passport.countries.length;

  const findsLabel = formatPassportStatLabel('finds', finds, locale);
  const countriesLabel = formatPassportStatLabel('countries', countries, locale);

  if (isRu) {
    const parts = [
      `Мой музыкальный паспорт в RadioAtlas${scope}: ${finds} ${findsLabel} · ${countries} ${countriesLabel}${flags ? ` ${flags}` : ''}`
    ];
    if (topStation) parts.push(`Станция: ${topStation}`);
    if (topTrack) parts.push(`Трек: ${topTrack}`);
    return parts.join('\n');
  }

  const parts = [
    `My RadioAtlas musical passport${scope}: ${finds} ${findsLabel} · ${countries} ${countriesLabel}${flags ? ` ${flags}` : ''}`
  ];
  if (topStation) parts.push(`Top station: ${topStation}`);
  if (topTrack) parts.push(`Track: ${topTrack}`);
  return parts.join('\n');
};
