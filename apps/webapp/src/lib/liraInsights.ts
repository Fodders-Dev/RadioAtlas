import type { TrackHistoryItem } from '../state/radio/types';
import type { StationLite } from '../types';
import { countryCodeOf, localizedCountry } from './countryName';
import { stationGenreFamily, type GenreFamily } from './stationGenre';

const MS_PER_DAY = 86_400_000;
const EVENING_SESSION_SHIFT_MS = 5 * 3_600_000;
const MIN_CONSECUTIVE_SESSION_GAP_MS = 10 * 3_600_000;
const STREAK_LOOKBACK_DAYS = 14;
const API_SUMMARY_MAX_CHARS = 200;

export type LiraInsightKind = 'genre-country-streak' | 'station-loyalty' | 'time-ritual';

export type LiraInsight = {
  kind: LiraInsightKind;
  headline: string;
  actionLabel: string;
  actionQuery: string;
  apiSummary: string;
  neighborCountryCode?: string;
  neighborCity?: string;
  findCount: number;
  dayCount: number;
};

export type DetectLiraInsightInput = {
  trackHistory: TrackHistoryItem[];
  knownStations: StationLite[];
  catalogPool?: StationLite[];
  currentStation?: StationLite | null;
  now?: number;
  locale: string;
};

type MusicGenreFamily = Exclude<GenreFamily, 'talk'>;
type TimeWindow = 'morning' | 'day' | 'evening' | 'night';

type NeighborCandidate = {
  code: string;
  cityRu: string;
  cityLocativeRu: string;
  cityEn: string;
};

const NEIGHBORS_BY_COUNTRY: Record<string, readonly NeighborCandidate[]> = {
  JP: [
    { code: 'KR', cityRu: 'Сеул', cityLocativeRu: 'Сеуле', cityEn: 'Seoul' },
    { code: 'TW', cityRu: 'Тайбэй', cityLocativeRu: 'Тайбэе', cityEn: 'Taipei' }
  ],
  KR: [
    { code: 'JP', cityRu: 'Токио', cityLocativeRu: 'Токио', cityEn: 'Tokyo' },
    { code: 'TH', cityRu: 'Бангкок', cityLocativeRu: 'Бангкоке', cityEn: 'Bangkok' }
  ],
  GB: [
    { code: 'FR', cityRu: 'Париж', cityLocativeRu: 'Париже', cityEn: 'Paris' },
    { code: 'DE', cityRu: 'Берлин', cityLocativeRu: 'Берлине', cityEn: 'Berlin' }
  ],
  DE: [
    { code: 'NL', cityRu: 'Амстердам', cityLocativeRu: 'Амстердаме', cityEn: 'Amsterdam' },
    { code: 'GB', cityRu: 'Лондон', cityLocativeRu: 'Лондоне', cityEn: 'London' }
  ],
  NL: [
    { code: 'BE', cityRu: 'Брюссель', cityLocativeRu: 'Брюсселе', cityEn: 'Brussels' },
    { code: 'DE', cityRu: 'Берлин', cityLocativeRu: 'Берлине', cityEn: 'Berlin' }
  ],
  FR: [
    { code: 'IT', cityRu: 'Милан', cityLocativeRu: 'Милане', cityEn: 'Milan' },
    { code: 'BE', cityRu: 'Брюссель', cityLocativeRu: 'Брюсселе', cityEn: 'Brussels' }
  ],
  IT: [
    { code: 'FR', cityRu: 'Париж', cityLocativeRu: 'Париже', cityEn: 'Paris' },
    { code: 'ES', cityRu: 'Барселона', cityLocativeRu: 'Барселоне', cityEn: 'Barcelona' }
  ],
  ES: [
    { code: 'PT', cityRu: 'Лиссабон', cityLocativeRu: 'Лиссабоне', cityEn: 'Lisbon' },
    { code: 'FR', cityRu: 'Париж', cityLocativeRu: 'Париже', cityEn: 'Paris' }
  ],
  US: [
    { code: 'CA', cityRu: 'Монреаль', cityLocativeRu: 'Монреале', cityEn: 'Montreal' },
    { code: 'GB', cityRu: 'Лондон', cityLocativeRu: 'Лондоне', cityEn: 'London' }
  ],
  CA: [
    { code: 'US', cityRu: 'Чикаго', cityLocativeRu: 'Чикаго', cityEn: 'Chicago' },
    { code: 'FR', cityRu: 'Париж', cityLocativeRu: 'Париже', cityEn: 'Paris' }
  ],
  BR: [
    { code: 'AR', cityRu: 'Буэнос-Айрес', cityLocativeRu: 'Буэнос-Айресе', cityEn: 'Buenos Aires' },
    { code: 'CO', cityRu: 'Богота', cityLocativeRu: 'Боготе', cityEn: 'Bogota' }
  ],
  AR: [
    { code: 'BR', cityRu: 'Сан-Паулу', cityLocativeRu: 'Сан-Паулу', cityEn: 'Sao Paulo' },
    { code: 'UY', cityRu: 'Монтевидео', cityLocativeRu: 'Монтевидео', cityEn: 'Montevideo' }
  ],
  RU: [
    { code: 'GE', cityRu: 'Тбилиси', cityLocativeRu: 'Тбилиси', cityEn: 'Tbilisi' },
    { code: 'DE', cityRu: 'Берлин', cityLocativeRu: 'Берлине', cityEn: 'Berlin' }
  ],
  TR: [
    { code: 'GR', cityRu: 'Афины', cityLocativeRu: 'Афинах', cityEn: 'Athens' },
    { code: 'DE', cityRu: 'Берлин', cityLocativeRu: 'Берлине', cityEn: 'Berlin' }
  ],
  SE: [
    { code: 'NO', cityRu: 'Осло', cityLocativeRu: 'Осло', cityEn: 'Oslo' },
    { code: 'DK', cityRu: 'Копенгаген', cityLocativeRu: 'Копенгагене', cityEn: 'Copenhagen' }
  ]
};

const FALLBACK_NEIGHBORS: readonly NeighborCandidate[] = [
  { code: 'JP', cityRu: 'Токио', cityLocativeRu: 'Токио', cityEn: 'Tokyo' },
  { code: 'FR', cityRu: 'Париж', cityLocativeRu: 'Париже', cityEn: 'Paris' },
  { code: 'KR', cityRu: 'Сеул', cityLocativeRu: 'Сеуле', cityEn: 'Seoul' }
];

type GenreCopy = {
  ruStationGenPl: string;
  ruAcc: string;
  enStation: string;
  en: string;
};

const GENRE_COPY: Record<MusicGenreFamily, GenreCopy> = {
  electronic: { ruStationGenPl: 'электронных станций', ruAcc: 'электронику', enStation: 'electronic stations', en: 'electronic music' },
  jazz: { ruStationGenPl: 'джазовых станций', ruAcc: 'джаз', enStation: 'jazz stations', en: 'jazz' },
  chill: { ruStationGenPl: 'спокойных станций', ruAcc: 'спокойную музыку', enStation: 'chill stations', en: 'chill music' },
  rock: { ruStationGenPl: 'рок-станций', ruAcc: 'рок', enStation: 'rock stations', en: 'rock' },
  hiphop: { ruStationGenPl: 'хип-хоп станций', ruAcc: 'хип-хоп', enStation: 'hip-hop stations', en: 'hip-hop' },
  classical: { ruStationGenPl: 'классических станций', ruAcc: 'классику', enStation: 'classical stations', en: 'classical music' },
  world: { ruStationGenPl: 'станций с музыкой мира', ruAcc: 'музыку мира', enStation: 'world music stations', en: 'world music' },
  pop: { ruStationGenPl: 'поп-станций', ruAcc: 'поп-музыку', enStation: 'pop stations', en: 'pop music' }
};

// Natural genitive plural forms for honest "tracks from X genre stations" phrasing.
const COUNTRY_ADJ_RU_GEN_PL: Record<string, string> = {
  JP: 'японских',
  KR: 'корейских',
  GB: 'британских',
  DE: 'немецких',
  FR: 'французских',
  US: 'американских',
  BR: 'бразильских',
  IT: 'итальянских',
  ES: 'испанских',
  RU: 'российских',
  NL: 'нидерландских',
  SE: 'шведских',
  CA: 'канадских',
  AR: 'аргентинских',
  TR: 'турецких'
};

const COUNTRY_ADJ_EN: Record<string, string> = {
  JP: 'Japanese',
  KR: 'Korean',
  GB: 'British',
  DE: 'German',
  FR: 'French',
  US: 'American',
  BR: 'Brazilian',
  IT: 'Italian',
  ES: 'Spanish',
  RU: 'Russian',
  NL: 'Dutch',
  SE: 'Swedish',
  CA: 'Canadian',
  AR: 'Argentine',
  TR: 'Turkish'
};

const pluralRu = (n: number, one: string, few: string, many: string): string => {
  const abs = Math.abs(n) % 100;
  const mod10 = abs % 10;
  if (abs >= 11 && abs <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
};

const localDayNumber = (ms: number): number => {
  const d = new Date(ms);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY);
};

const isEveningHour = (hour: number): boolean => hour >= 17 || hour <= 2;

const timeWindowOfHour = (hour: number): TimeWindow => {
  if (hour >= 0 && hour <= 4) return 'night';
  if (hour >= 5 && hour <= 11) return 'morning';
  if (hour >= 12 && hour <= 17) return 'day';
  return 'evening';
};

const maxConsecutiveSessionRun = (dayTimestamps: ReadonlyMap<number, number>): number => {
  const entries = [...dayTimestamps.entries()].sort((a, b) => a[0] - b[0]);
  if (!entries.length) return 0;
  let best = 1;
  let current = 1;
  for (let i = 1; i < entries.length; i += 1) {
    const [prevDay, prevTs] = entries[i - 1]!;
    const [day, ts] = entries[i]!;
    // Require both the next logical evening AND a genuine >= 10h gap between
    // sessions so late-night saves around midnight (e.g. 23:55 and 00:05) never
    // count as two consecutive evenings.
    if (day - prevDay === 1 && Math.abs(ts - prevTs) >= MIN_CONSECUTIVE_SESSION_GAP_MS) {
      current += 1;
      if (current > best) best = current;
    } else if (day !== prevDay) {
      current = 1;
    }
  }
  return best;
};

const clampApiSummary = (value: string): string =>
  value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, API_SUMMARY_MAX_CHARS);

const formatRuStationPhrase = (countryCode: string, genre: MusicGenreFamily, station: StationLite, locale: string): string => {
  const genreInfo = GENRE_COPY[genre];
  const adj = COUNTRY_ADJ_RU_GEN_PL[countryCode];
  if (adj) return `${adj} ${genreInfo.ruStationGenPl}`;
  const country = localizedCountry(station, locale);
  return country ? `${genreInfo.ruStationGenPl} (${country})` : genreInfo.ruStationGenPl;
};

const formatEnStationPhrase = (countryCode: string, genre: MusicGenreFamily, station: StationLite, locale: string): string => {
  const genreInfo = GENRE_COPY[genre];
  const adj = COUNTRY_ADJ_EN[countryCode];
  if (adj) return `${adj} ${genreInfo.enStation}`;
  const country = localizedCountry(station, locale);
  return country ? `${genreInfo.enStation} from ${country}` : genreInfo.enStation;
};

const pickNeighbor = (sourceCode: string, catalogPool: readonly StationLite[]): NeighborCandidate => {
  const candidates = (NEIGHBORS_BY_COUNTRY[sourceCode] ?? FALLBACK_NEIGHBORS).filter(
    (candidate) => candidate.code !== sourceCode
  );
  if (catalogPool.length) {
    const poolCodes = new Set(
      catalogPool.map((station) => countryCodeOf(station)).filter((code): code is string => Boolean(code))
    );
    const available = candidates.find((candidate) => poolCodes.has(candidate.code));
    if (available) return available;
  }
  return candidates[0] ?? FALLBACK_NEIGHBORS[0]!;
};

const cleanStationLabel = (name: string): string =>
  name.replace(/\s+/g, ' ').trim().slice(0, 64);

/**
 * Detects ONE truthful, pattern-grounded listening observation from real saved finds.
 * Returns null whenever history does not genuinely prove a pattern (zero fabrication).
 */
export const detectLiraInsight = ({
  trackHistory,
  knownStations,
  catalogPool = [],
  now = Date.now(),
  locale
}: DetectLiraInsightInput): LiraInsight | null => {
  const valid = trackHistory.filter(
    (item) =>
      Boolean(item && item.track?.trim() && item.stationId?.trim()) &&
      Number.isFinite(item.timestamp) &&
      item.timestamp > 0 &&
      item.timestamp <= now + MS_PER_DAY
  );
  if (valid.length < 2) return null;

  const isEn = /^en(?:-|$)/i.test(locale);
  const nowDay = localDayNumber(now);
  const stationMap = new Map<string, StationLite>();
  for (const station of knownStations) {
    if (station?.stationuuid) stationMap.set(station.stationuuid, station);
  }
  for (const station of catalogPool) {
    if (station?.stationuuid && !stationMap.has(station.stationuuid)) {
      stationMap.set(station.stationuuid, station);
    }
  }

  // Priority 1: Multi-evening / multi-day country + station genre family streak.
  type GroupEntry = {
    countryCode: string;
    genre: MusicGenreFamily;
    station: StationLite;
    findCount: number;
    days: Set<number>;
    eveningDayTs: Map<number, number>;
    earliestTs: number;
    latestTs: number;
  };
  const groups = new Map<string, GroupEntry>();
  for (const item of valid) {
    const dayNum = localDayNumber(item.timestamp);
    if (nowDay - dayNum > STREAK_LOOKBACK_DAYS) continue;
    const station = stationMap.get(item.stationId);
    if (!station) continue;
    const countryCode = countryCodeOf(station);
    const family = stationGenreFamily(station);
    if (!countryCode || !family || family === 'talk') continue;
    const key = `${countryCode}:${family}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        countryCode,
        genre: family,
        station,
        findCount: 0,
        days: new Set(),
        eveningDayTs: new Map(),
        earliestTs: item.timestamp,
        latestTs: item.timestamp
      };
      groups.set(key, group);
    }
    group.findCount += 1;
    group.days.add(dayNum);
    if (isEveningHour(new Date(item.timestamp).getHours())) {
      // Shift 00:00–04:59 back by 5h so 23:55 and 00:05 belong to the same evening session.
      const logicalEveningDay = localDayNumber(item.timestamp - EVENING_SESSION_SHIFT_MS);
      const prevTs = group.eveningDayTs.get(logicalEveningDay);
      if (prevTs === undefined || item.timestamp > prevTs) {
        group.eveningDayTs.set(logicalEveningDay, item.timestamp);
      }
    }
    if (item.timestamp < group.earliestTs) group.earliestTs = item.timestamp;
    if (item.timestamp > group.latestTs) group.latestTs = item.timestamp;
  }

  const rankedGroups = [...groups.values()]
    .map((group) => ({
      ...group,
      eveningStreak: maxConsecutiveSessionRun(group.eveningDayTs),
      dayCount: group.days.size
    }))
    .filter(
      (group) =>
        group.eveningStreak >= 2 ||
        (group.dayCount >= 2 &&
          group.findCount >= 3 &&
          group.latestTs - group.earliestTs >= MIN_CONSECUTIVE_SESSION_GAP_MS)
    )
    .sort(
      (a, b) =>
        b.eveningStreak - a.eveningStreak ||
        b.dayCount - a.dayCount ||
        b.findCount - a.findCount ||
        b.latestTs - a.latestTs
    );

  const topGroup = rankedGroups[0];
  if (topGroup) {
    const neighbor = pickNeighbor(topGroup.countryCode, catalogPool);
    const isConsecutiveEvening = topGroup.eveningStreak >= 2;
    const countWordRu = pluralRu(topGroup.eveningStreak, 'вечер', 'вечера', 'вечеров');
    const findsWordRu = pluralRu(topGroup.findCount, 'раз', 'раза', 'раз');
    const findsNounRu = pluralRu(topGroup.findCount, 'находка', 'находки', 'находок');

    if (isEn) {
      const stationPhrase = formatEnStationPhrase(topGroup.countryCode, topGroup.genre, topGroup.station, locale);
      const genreName = GENRE_COPY[topGroup.genre].en;
      const headline = isConsecutiveEvening
        ? `You’ve saved tracks from ${stationPhrase} ${topGroup.eveningStreak} evenings in a row. Want to hear what’s playing in ${neighbor.cityEn} tonight?`
        : `You’ve saved tracks from ${stationPhrase} ${topGroup.findCount} times over the past days. Want to hear how it sounds in ${neighbor.cityEn}?`;
      const apiSummary = isConsecutiveEvening
        ? `Saved tracks from ${stationPhrase} ${topGroup.eveningStreak} evenings in a row (${topGroup.findCount} finds)`
        : `Saved tracks from ${stationPhrase} ${topGroup.findCount} times across ${topGroup.dayCount} days`;
      return {
        kind: 'genre-country-streak',
        headline,
        actionLabel: `Listen to ${neighbor.cityEn}`,
        actionQuery: `Play ${genreName} from ${neighbor.cityEn}`,
        apiSummary: clampApiSummary(apiSummary),
        neighborCountryCode: neighbor.code,
        neighborCity: neighbor.cityEn,
        findCount: topGroup.findCount,
        dayCount: topGroup.dayCount
      };
    }

    const stationPhraseRu = formatRuStationPhrase(topGroup.countryCode, topGroup.genre, topGroup.station, locale);
    const genreAcc = GENRE_COPY[topGroup.genre].ruAcc;
    const headline = isConsecutiveEvening
      ? `Ты уже ${topGroup.eveningStreak} ${countWordRu} подряд сохраняешь треки с ${stationPhraseRu}. Давай сегодня послушаем, что играет в ${neighbor.cityLocativeRu}?`
      : `За последние дни ты уже ${topGroup.findCount} ${findsWordRu} сохранил треки с ${stationPhraseRu}. Давай послушаем, как это звучит в ${neighbor.cityLocativeRu}?`;
    const apiSummary = isConsecutiveEvening
      ? `${topGroup.eveningStreak} ${countWordRu} подряд сохраняет треки с ${stationPhraseRu} (${topGroup.findCount} ${findsNounRu})`
      : `${topGroup.findCount} ${findsNounRu} за ${topGroup.dayCount} дн. с ${stationPhraseRu}`;

    return {
      kind: 'genre-country-streak',
      headline,
      actionLabel: `Послушать ${neighbor.cityRu}`,
      actionQuery: `Покажи ${genreAcc} из ${neighbor.cityRu}`,
      apiSummary: clampApiSummary(apiSummary),
      neighborCountryCode: neighbor.code,
      neighborCity: neighbor.cityRu,
      findCount: topGroup.findCount,
      dayCount: topGroup.dayCount
    };
  }

  // Priority 2: Recurring favorite station (>= 3 saved finds).
  const byStation = new Map<string, { stationId: string; stationName: string; count: number; days: Set<number>; latestTs: number }>();
  for (const item of valid) {
    const known = stationMap.get(item.stationId);
    const stationName = cleanStationLabel(known?.name || item.stationName || '');
    if (!stationName) continue;
    let entry = byStation.get(item.stationId);
    if (!entry) {
      entry = { stationId: item.stationId, stationName, count: 0, days: new Set(), latestTs: 0 };
      byStation.set(item.stationId, entry);
    }
    entry.count += 1;
    entry.days.add(localDayNumber(item.timestamp));
    if (item.timestamp > entry.latestTs) entry.latestTs = item.timestamp;
  }

  const topStation = [...byStation.values()]
    .filter((entry) => entry.count >= 3)
    .sort((a, b) => b.count - a.count || b.latestTs - a.latestTs)[0];

  if (topStation) {
    if (isEn) {
      return {
        kind: 'station-loyalty',
        headline: `You already have ${topStation.count} finds from ${topStation.stationName}. Want me to find stations with a similar spirit?`,
        actionLabel: 'Similar stations',
        actionQuery: `Find stations similar to ${topStation.stationName}`,
        apiSummary: clampApiSummary(`${topStation.count} saved finds from ${topStation.stationName}`),
        findCount: topStation.count,
        dayCount: topStation.days.size
      };
    }
    const findsNoun = pluralRu(topStation.count, 'находка', 'находки', 'находок');
    return {
      kind: 'station-loyalty',
      headline: `С «${topStation.stationName}» у тебя уже ${topStation.count} ${findsNoun}. Подобрать похожие по духу эфиры?`,
      actionLabel: 'Похожие эфиры',
      actionQuery: `Подбери похожие станции на ${topStation.stationName}`,
      apiSummary: clampApiSummary(`${topStation.count} ${findsNoun} со станции ${topStation.stationName}`),
      findCount: topStation.count,
      dayCount: topStation.days.size
    };
  }

  // Priority 3: Time-of-day ritual (>= 3 finds across >= 2 distinct logical sessions in the current window).
  const currentWindow = timeWindowOfHour(new Date(now).getHours());
  if (currentWindow !== 'day') {
    const matching = valid.filter((item) => timeWindowOfHour(new Date(item.timestamp).getHours()) === currentWindow);
    const matchingDays = new Set(
      matching.map((item) =>
        currentWindow === 'night' || currentWindow === 'evening'
          ? localDayNumber(item.timestamp - EVENING_SESSION_SHIFT_MS)
          : localDayNumber(item.timestamp)
      )
    );
    const matchingTimes = matching.map((item) => item.timestamp);
    const spanMs = matchingTimes.length ? Math.max(...matchingTimes) - Math.min(...matchingTimes) : 0;
    if (matching.length >= 3 && matchingDays.size >= 2 && spanMs >= MIN_CONSECUTIVE_SESSION_GAP_MS) {
      if (isEn) {
        const label = currentWindow === 'night' ? 'late at night' : currentWindow === 'morning' ? 'in the morning' : 'in the evening';
        const ask = currentWindow === 'night'
          ? 'Play calm late-night radio'
          : currentWindow === 'morning'
            ? 'Play warm morning radio'
            : 'Play relaxed evening radio';
        return {
          kind: 'time-ritual',
          headline: `You often catch tracks ${label} — ${matching.length} finds across ${matchingDays.size} days. Want a fitting live stream?`,
          actionLabel: currentWindow === 'night' ? 'For tonight' : currentWindow === 'morning' ? 'For the morning' : 'For this evening',
          actionQuery: ask,
          apiSummary: clampApiSummary(`${matching.length} finds caught ${label} across ${matchingDays.size} days`),
          findCount: matching.length,
          dayCount: matchingDays.size
        };
      }
      const phrase = currentWindow === 'night' ? 'ночью' : currentWindow === 'morning' ? 'по утрам' : 'по вечерам';
      const actionLabel = currentWindow === 'night' ? 'Тихое на ночь' : currentWindow === 'morning' ? 'На утро' : 'На вечер';
      const actionQuery =
        currentWindow === 'night'
          ? 'Подбери спокойное радио на ночь'
          : currentWindow === 'morning'
            ? 'Подбери лёгкое радио на утро'
            : 'Подбери атмосферное радио на вечер';
      const findsNoun = pluralRu(matching.length, 'находка', 'находки', 'находок');
      return {
        kind: 'time-ritual',
        headline: `Ты часто ловишь треки ${phrase} — уже ${matching.length} ${findsNoun} за ${matchingDays.size} дн. Подобрать эфир под это время?`,
        actionLabel,
        actionQuery,
        apiSummary: clampApiSummary(`${matching.length} ${findsNoun} ${phrase} за ${matchingDays.size} дн.`),
        findCount: matching.length,
        dayCount: matchingDays.size
      };
    }
  }

  return null;
};
