import { countryCodeFromName, stationTimeZone } from './stationClock';
import { solarDayPhase, type SolarDayPhase } from './solarTerminator';

export type PlaceClock = {
  time: string;
  phase: SolarDayPhase;
  approximate: boolean;
  timeZone: string | null;
};

// Curated city/state -> IANA timezone lookup for multi-timezone countries where
// country-level Intl.Locale.getTimeZones() intentionally returns >1 zone.
const CITY_TIMEZONES: ReadonlyArray<readonly [string, string]> = [
  // Russia
  ['moscow', 'Europe/Moscow'], ['москва', 'Europe/Moscow'], ['moskva', 'Europe/Moscow'],
  ['saint petersburg', 'Europe/Moscow'], ['st petersburg', 'Europe/Moscow'], ['санкт-петербург', 'Europe/Moscow'],
  ['казань', 'Europe/Moscow'], ['kazan', 'Europe/Moscow'],
  ['калининград', 'Europe/Kaliningrad'], ['kaliningrad', 'Europe/Kaliningrad'],
  ['самара', 'Europe/Samara'], ['samara', 'Europe/Samara'],
  ['екатеринбург', 'Asia/Yekaterinburg'], ['yekaterinburg', 'Asia/Yekaterinburg'], ['ekaterinburg', 'Asia/Yekaterinburg'],
  ['омск', 'Asia/Omsk'], ['omsk', 'Asia/Omsk'],
  ['новосибирск', 'Asia/Novosibirsk'], ['novosibirsk', 'Asia/Novosibirsk'],
  ['красноярск', 'Asia/Krasnoyarsk'], ['krasnoyarsk', 'Asia/Krasnoyarsk'],
  ['иркутск', 'Asia/Irkutsk'], ['irkutsk', 'Asia/Irkutsk'],
  ['владивосток', 'Asia/Vladivostok'], ['vladivostok', 'Asia/Vladivostok'],
  ['kamchatka', 'Asia/Kamchatka'], ['камчатка', 'Asia/Kamchatka'], ['петропавловск', 'Asia/Kamchatka'],
  // United States
  ['new york', 'America/New_York'], ['boston', 'America/New_York'], ['miami', 'America/New_York'],
  ['atlanta', 'America/New_York'], ['washington', 'America/New_York'], ['detroit', 'America/New_York'],
  ['florida', 'America/New_York'], ['philadelphia', 'America/New_York'],
  ['chicago', 'America/Chicago'], ['dallas', 'America/Chicago'], ['houston', 'America/Chicago'],
  ['austin', 'America/Chicago'], ['texas', 'America/Chicago'], ['new orleans', 'America/Chicago'],
  ['denver', 'America/Denver'], ['colorado', 'America/Denver'], ['salt lake', 'America/Denver'],
  ['phoenix', 'America/Phoenix'], ['arizona', 'America/Phoenix'],
  ['los angeles', 'America/Los_Angeles'], ['san francisco', 'America/Los_Angeles'],
  ['seattle', 'America/Los_Angeles'], ['portland', 'America/Los_Angeles'],
  ['california', 'America/Los_Angeles'], ['las vegas', 'America/Los_Angeles'], ['san diego', 'America/Los_Angeles'],
  ['alaska', 'America/Anchorage'], ['anchorage', 'America/Anchorage'],
  ['hawaii', 'Pacific/Honolulu'], ['honolulu', 'Pacific/Honolulu'],
  // Canada
  ['toronto', 'America/Toronto'], ['montreal', 'America/Toronto'], ['ottawa', 'America/Toronto'],
  ['ontario', 'America/Toronto'], ['quebec', 'America/Toronto'],
  ['calgary', 'America/Edmonton'], ['edmonton', 'America/Edmonton'], ['alberta', 'America/Edmonton'],
  ['vancouver', 'America/Vancouver'], ['british columbia', 'America/Vancouver'],
  // Brazil
  ['sao paulo', 'America/Sao_Paulo'], ['são paulo', 'America/Sao_Paulo'],
  ['rio de janeiro', 'America/Sao_Paulo'], ['brasilia', 'America/Sao_Paulo'], ['brasília', 'America/Sao_Paulo'],
  ['manaus', 'America/Manaus'], ['amazonas', 'America/Manaus'],
  // Australia
  ['sydney', 'Australia/Sydney'], ['melbourne', 'Australia/Melbourne'], ['new south wales', 'Australia/Sydney'],
  ['victoria', 'Australia/Melbourne'], ['brisbane', 'Australia/Brisbane'], ['queensland', 'Australia/Brisbane'],
  ['adelaide', 'Australia/Adelaide'], ['perth', 'Australia/Perth'], ['western australia', 'Australia/Perth'],
  // Mexico & Indonesia & Kazakhstan & Ukraine & Iberia & Greater China
  ['mexico city', 'America/Mexico_City'], ['tijuana', 'America/Tijuana'], ['cancun', 'America/Cancun'], ['cancún', 'America/Cancun'],
  ['jakarta', 'Asia/Jakarta'], ['bali', 'Asia/Makassar'], ['denpasar', 'Asia/Makassar'],
  ['almaty', 'Asia/Almaty'], ['алматы', 'Asia/Almaty'], ['astana', 'Asia/Almaty'], ['астана', 'Asia/Almaty'],
  ['kyiv', 'Europe/Kyiv'], ['kiev', 'Europe/Kyiv'], ['киев', 'Europe/Kyiv'], ['київ', 'Europe/Kyiv'],
  ['lisbon', 'Europe/Lisbon'], ['azores', 'Atlantic/Azores'],
  ['madrid', 'Europe/Madrid'], ['barcelona', 'Europe/Madrid'], ['canary', 'Atlantic/Canary'],
  ['beijing', 'Asia/Shanghai'], ['shanghai', 'Asia/Shanghai'],
  ['hong kong', 'Asia/Hong_Kong'], ['taipei', 'Asia/Taipei']
];

const lookupCityZone = (...hints: Array<string | null | undefined>): string | null => {
  const haystack = hints
    .filter(Boolean)
    .map((v) => String(v).trim().toLowerCase())
    .join(' ');
  if (!haystack) return null;
  for (const [needle, zone] of CITY_TIMEZONES) {
    if (haystack.includes(needle)) return zone;
  }
  return null;
};

const formatInZone = (date: Date, timeZone: string, locale: string): string | null => {
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone
    }).format(date);
  } catch {
    return null;
  }
};

export type ResolvePlaceClockInput = {
  lat: number;
  lon: number;
  country?: string | null;
  countrycode?: string | null;
  state?: string | null;
  cityName?: string | null;
  now?: Date;
  locale?: string;
};

/**
 * Resolves live local wall-clock time + astronomical day/night phase for a map point.
 * Uses exact single-zone IANA data first, then curated multi-zone city names,
 * and finally an explicitly marked longitude-based solar estimate (~HH:MM).
 */
export const resolvePlaceClock = ({
  lat,
  lon,
  country,
  countrycode,
  state,
  cityName,
  now = new Date(),
  locale = 'ru-RU'
}: ResolvePlaceClockInput): PlaceClock => {
  const phase = solarDayPhase(lat, lon, now);
  const code = (countrycode || '').trim().toUpperCase() || countryCodeFromName(country);
  const exactZone = stationTimeZone(code) ?? lookupCityZone(cityName, state);

  if (exactZone) {
    const formatted = formatInZone(now, exactZone, locale);
    if (formatted) {
      return { time: formatted, phase, approximate: false, timeZone: exactZone };
    }
  }

  // Honest solar longitude fallback when a multi-timezone country has no known city mapping.
  const offsetHours = Math.max(-12, Math.min(14, Math.round(lon / 15)));
  const shifted = new Date(now.getTime() + offsetHours * 3_600_000);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return {
    time: `${hh}:${mm}`,
    phase,
    approximate: true,
    timeZone: null
  };
};
