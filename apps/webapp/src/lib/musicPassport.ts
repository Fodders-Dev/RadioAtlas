import type { TrackHistoryItem } from '../state/radio/types';
import type { StationLite } from '../types';
import { countryCodeOf, localizedCountry } from './countryName';
import { countryFlagEmoji } from './homeMemory';

export type PassportStyleId = 'paper' | 'night-earth' | 'vinyl-gold' | 'aurora-ink';

export type PassportStyleMeta = {
  id: PassportStyleId;
  collector: boolean;
  labelKey: 'passport.styles.paper' | 'passport.styles.nightEarth' | 'passport.styles.vinylGold' | 'passport.styles.auroraInk';
};

export const PASSPORT_STYLES: ReadonlyArray<PassportStyleMeta> = [
  { id: 'paper', collector: false, labelKey: 'passport.styles.paper' },
  { id: 'night-earth', collector: false, labelKey: 'passport.styles.nightEarth' },
  { id: 'vinyl-gold', collector: true, labelKey: 'passport.styles.vinylGold' },
  { id: 'aurora-ink', collector: true, labelKey: 'passport.styles.auroraInk' }
];

export const PASSPORT_STYLE_STORAGE_KEY = 'radio:passport-style:v1';

const isPassportStyleId = (value: unknown): value is PassportStyleId =>
  value === 'paper' || value === 'night-earth' || value === 'vinyl-gold' || value === 'aurora-ink';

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
  topStationName: string;
  topTrack: string;
  countries: string[];
};

export type MusicPassportSummary = {
  totalFinds: number;
  countries: PassportCountryStamp[];
  uniqueCityCount: number;
  topStations: PassportTopStation[];
  months: PassportMonthRecap[];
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
  type MonthAcc = {
    key: string;
    year: number;
    monthIndex: number;
    findCount: number;
    countries: Set<string>;
    stationCounts: Map<string, number>;
    topTrack: string;
    latestTimestamp: number;
  };

  const countryMap = new Map<string, CountryAcc>();
  const stationAccMap = new Map<string, StationAcc>();
  const monthMap = new Map<string, MonthAcc>();
  const globalCities = new Set<string>();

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

    if (rawCountry) {
      const existing = countryMap.get(rawCountry);
      if (existing) {
        existing.findCount += 1;
        existing.stations.add(find.stationId);
        if (city) {
          existing.cities.add(city);
          globalCities.add(`${rawCountry}::${city.toLocaleLowerCase()}`);
        }
        if (ts > existing.lastTimestamp) existing.lastTimestamp = ts;
      } else {
        const cities = new Set<string>();
        if (city) {
          cities.add(city);
          globalCities.add(`${rawCountry}::${city.toLocaleLowerCase()}`);
        }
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
        const existingMonth = monthMap.get(key);
        const sName = find.stationName || station?.name || find.stationId;
        if (existingMonth) {
          existingMonth.findCount += 1;
          if (countryLabel) existingMonth.countries.add(countryLabel);
          existingMonth.stationCounts.set(sName, (existingMonth.stationCounts.get(sName) ?? 0) + 1);
          if (ts >= existingMonth.latestTimestamp) {
            existingMonth.latestTimestamp = ts;
            existingMonth.topTrack = find.track;
          }
        } else {
          const countries = new Set<string>();
          if (countryLabel) countries.add(countryLabel);
          monthMap.set(key, {
            key,
            year: d.getFullYear(),
            monthIndex: d.getMonth(),
            findCount: 1,
            countries,
            stationCounts: new Map([[sName, 1]]),
            topTrack: find.track,
            latestTimestamp: ts
          });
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
      return {
        key: m.key,
        label: formatMonthLabel(m.year, m.monthIndex, locale),
        findCount: m.findCount,
        countryCount: m.countries.size,
        topStationName,
        topTrack: m.topTrack,
        countries: [...m.countries]
      };
    });

  return {
    totalFinds: valid.length,
    countries,
    uniqueCityCount: globalCities.size,
    topStations,
    months,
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
  const flags = passport.countries.slice(0, 5).map((c) => c.flagEmoji).filter(Boolean).join(' ');

  if (isRu) {
    const scope = selectedMonth ? ` (${selectedMonth.label})` : '';
    const finds = selectedMonth ? selectedMonth.findCount : passport.totalFinds;
    const countries = selectedMonth ? selectedMonth.countryCount : passport.countries.length;
    const plural = (n: number, one: string, few: string, many: string) => {
      const cat = new Intl.PluralRules('ru').select(n);
      return `${n} ${cat === 'one' ? one : cat === 'few' ? few : many}`;
    };
    const parts = [
      `Мой музыкальный паспорт в RadioAtlas${scope}: ${plural(finds, 'находка', 'находки', 'находок')} · ${plural(countries, 'страна', 'страны', 'стран')}${flags ? ` ${flags}` : ''}`
    ];
    if (topStation) parts.push(`Станция: ${topStation}`);
    if (topTrack) parts.push(`Трек: ${topTrack}`);
    return parts.join('\n');
  }

  const scope = selectedMonth ? ` (${selectedMonth.label})` : '';
  const finds = selectedMonth ? selectedMonth.findCount : passport.totalFinds;
  const countries = selectedMonth ? selectedMonth.countryCount : passport.countries.length;
  const parts = [
    `My RadioAtlas musical passport${scope}: ${finds} finds · ${countries} countries${flags ? ` ${flags}` : ''}`
  ];
  if (topStation) parts.push(`Top station: ${topStation}`);
  if (topTrack) parts.push(`Track: ${topTrack}`);
  return parts.join('\n');
};
