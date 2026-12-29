import type { CityLocation } from './cityLocation.js';

export type RegionLocation = { name: string; lat: number; lon: number };

const RU_COUNTRY_NAMES = new Set([
  'russia',
  'russian federation',
  'the russian federation',
  'россия',
  'российская федерация'
]);

const normalize = (value: string) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/['’`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');

const isRussianStation = (station: { country?: string; countrycode?: string }): boolean => {
  const code = station.countrycode?.trim().toUpperCase();
  if (code) return code === 'RU';
  return RU_COUNTRY_NAMES.has(normalize(station.country || ''));
};

// Broad macro-regions or placeholder strings that must NEVER pin a station to a city.
const REJECTED_REGIONS = new Set([
  'ru',
  'russia',
  'russian',
  'russian federation',
  'the russian federation',
  'россия',
  'российская федерация',
  'web',
  'pangea',
  'world',
  'online',
  'volga',
  'волга',
  'ural',
  'урал',
  'siberia',
  'сибирь',
  'fareast',
  'far east',
  'дальний восток'
]);

// Federal subject capital coordinates (used ONLY when explicit station coords and
// exact city lookup are unavailable — kept in `regionLocation`, never `lat`/`lon`).
type RegionEntry = { name: string; lat: number; lon: number; aliases: readonly string[] };

const RUSSIAN_REGIONS: readonly RegionEntry[] = [
  { name: 'Moscow', lat: 55.75204, lon: 37.61781, aliases: ['moskva', 'moskow', 'mosscow', 'г москва'] },
  { name: 'Moscow Oblast', lat: 55.75204, lon: 37.61781, aliases: ['moskovskaja oblast', 'moskovskaya oblast', 'moscow oblast', 'moscow region', 'московская область', 'подмосковье'] },
  { name: 'Saint Petersburg', lat: 59.93863, lon: 30.31413, aliases: ['sankt peterburg', 'russia spb', 'russia saint petersburg', 'spb', 'спб', 'санкт петербург', 'питер'] },
  { name: 'Leningrad Oblast', lat: 59.93863, lon: 30.31413, aliases: ['leningradskaja oblast', 'leningradskaya oblast', 'leningrad oblast', 'leningrad region', 'ленинградская область'] },
  { name: 'Sverdlovsk Oblast', lat: 56.83893, lon: 60.6057, aliases: ['sverdlovskaja oblast', 'sverdlovskaya oblast', 'sverdlovsk oblast', 'sverdlovsk region', 'свердловская область'] },
  { name: 'Krasnodar Krai', lat: 45.03547, lon: 38.97531, aliases: ['krasnodarskij kraj', 'krasnodarskiy kray', 'krasnodarsky krai', 'krasnodar krai', 'krasnodar region', 'краснодарский край', 'кубань'] },
  { name: 'Bashkortostan', lat: 54.73876, lon: 55.97206, aliases: ['bashkortostan respublika', 'bashkortostan', 'republic of bashkortostan', 'respublika bashkortostan', 'башкортостан', 'республика башкортостан', 'башкирия'] },
  { name: 'Tatarstan', lat: 55.79613, lon: 49.10641, aliases: ['tatarstan respublika', 'tatarstan', 'republic of tatarstan', 'respublika tatarstan', 'татарстан', 'республика татарстан'] },
  { name: 'Chelyabinsk Oblast', lat: 55.16444, lon: 61.43684, aliases: ['chelyabinskaya oblast', 'chelyabinskaja oblast', 'cheljabinskaja oblast', 'chelyabinsk oblast', 'chelyabinsk region', 'челябинская область'] },
  { name: 'Altai Krai', lat: 53.35478, lon: 83.76978, aliases: ['altajskij kraj', 'altayskiy kray', 'altai krai', 'altai region', 'алтайский край'] },
  { name: 'Altai Republic', lat: 51.95781, lon: 85.96063, aliases: ['altaj respublika', 'altay respublika', 'altai republic', 'republic of altai', 'республика алтай', 'горный алтай'] },
  { name: 'Novosibirsk Oblast', lat: 55.00835, lon: 82.93573, aliases: ['novosibirskaja oblast', 'novosibirskaya oblast', 'novosibirsk oblast', 'novosibirsk region', 'новосибирская область'] },
  { name: 'Perm Krai', lat: 58.01046, lon: 56.22944, aliases: ['permskij kraj', 'permskiy kray', 'perm krai', 'perm region', 'пермский край'] },
  { name: 'Khabarovsk Krai', lat: 48.48022, lon: 135.07192, aliases: ['habarovskij kraj', 'khabarovskiy kray', 'khabarovsk krai', 'khabarovsk region', 'хабаровский край'] },
  { name: 'Kemerovo Oblast', lat: 55.35497, lon: 86.08731, aliases: ['kemerovskaja oblast', 'kemerovskaya oblast', 'kemerovo oblast', 'kemerovo region', 'кемеровская область', 'кузбасс'] },
  { name: 'Dagestan', lat: 42.98491, lon: 47.50472, aliases: ['dagestan respublika', 'dagestan', 'republic of dagestan', 'respublika dagestan', 'дагестан', 'республика дагестан'] },
  { name: 'Krasnoyarsk Krai', lat: 56.01528, lon: 92.89325, aliases: ['krasnojarskij kraj', 'krasnoyarskiy kray', 'krasnoyarsk krai', 'krasnoyarsk region', 'красноярский край'] },
  { name: 'Nizhny Novgorod Oblast', lat: 56.32689, lon: 44.00599, aliases: ['nizhegorodskaya oblast', 'nizhegorodskaja oblast', 'nizhny novgorod oblast', 'nizhny novgorod region', 'нижегородская область'] },
  { name: 'Samara Oblast', lat: 53.19588, lon: 50.1002, aliases: ['samarskaja oblast', 'samarskaya oblast', 'samara oblast', 'samara region', 'самарская область'] },
  { name: 'Tyumen Oblast', lat: 57.15298, lon: 65.54123, aliases: ['tjumenskaja oblast', 'tyumenskaya oblast', 'tyumen oblast', 'tyumen region', 'тюменская область'] },
  { name: 'Rostov Oblast', lat: 47.23571, lon: 39.7015, aliases: ['rostovskaja oblast', 'rostovskaya oblast', 'rostov oblast', 'rostov region', 'ростовская область'] },
  { name: 'Penza Oblast', lat: 53.19504, lon: 45.01832, aliases: ['penzenskaja oblast', 'penzenskaya oblast', 'penza oblast', 'penza region', 'пензенская область'] },
  { name: 'Kamchatka Krai', lat: 53.03702, lon: 158.65591, aliases: ['kamchatskiy kray', 'kamchatskij kraj', 'kamchatka krai', 'kamchatka', 'камчатский край', 'камчатка'] },
  { name: 'Voronezh Oblast', lat: 51.66833, lon: 39.19204, aliases: ['voronezhskaya oblast', 'voronezhskaja oblast', 'voronezh oblast', 'voronezh region', 'воронежская область'] },
  { name: 'Chechnya', lat: 43.31778, lon: 45.69491, aliases: ['chechenskaya respublika', 'chechenskaja respublika', 'chechnya', 'chechen republic', 'чеченская республика', 'чечня'] },
  { name: 'Irkutsk Oblast', lat: 52.28697, lon: 104.30502, aliases: ['irkutskaja oblast', 'irkutskaya oblast', 'irkutsk oblast', 'irkutsk region', 'иркутская область'] },
  { name: 'Saratov Oblast', lat: 51.53356, lon: 46.03426, aliases: ['saratovskaja oblast', 'saratovskaya oblast', 'saratov oblast', 'saratov region', 'саратовская область'] },
  { name: 'Kaliningrad Oblast', lat: 54.70639, lon: 20.51102, aliases: ['kaliningradskaja oblast', 'kaliningradskaya oblast', 'kaliningrad oblast', 'kaliningrad region', 'калининградская область'] },
  { name: 'Buryatia', lat: 51.83351, lon: 107.58413, aliases: ['burjatija respublika', 'buryatiya respublika', 'buryatia', 'republic of buryatia', 'бурятия', 'республика бурятия'] },
  { name: 'Bryansk Oblast', lat: 53.24356, lon: 34.36341, aliases: ['brjanskaja oblast', 'bryanskaya oblast', 'bryansk oblast', 'bryansk region', 'брянская область'] },
  { name: 'Stavropol Krai', lat: 45.04452, lon: 41.96908, aliases: ['stavropolskij kraj', 'stavropolskiy kray', 'stavropol krai', 'stavropol region', 'ставропольский край'] },
  { name: 'Omsk Oblast', lat: 54.98848, lon: 73.32424, aliases: ['omskaja oblast', 'omskaya oblast', 'omsk oblast', 'omsk region', 'омская область'] },
  { name: 'Ryazan Oblast', lat: 54.62922, lon: 39.73638, aliases: ['rjazanskaja oblast', 'ryazanskaya oblast', 'ryazan oblast', 'ryazan region', 'рязанская область'] },
  { name: 'Arkhangelsk Oblast', lat: 64.53991, lon: 40.51576, aliases: ['arhangelskaja oblast', 'arkhangelskaya oblast', 'arkhangelsk oblast', 'arkhangelsk region', 'архангельская область'] },
  { name: 'Magadan Oblast', lat: 59.56115, lon: 150.83014, aliases: ['magadanskaja oblast', 'magadanskaya oblast', 'magadan oblast', 'magadan region', 'магаданская область'] },
  { name: 'Ulyanovsk Oblast', lat: 54.31419, lon: 48.40313, aliases: ['uljanovskaja oblast', 'ulyanovskaya oblast', 'ulyanovsk oblast', 'ulyanovsk region', 'ульяновская область'] },
  { name: 'Kostroma Oblast', lat: 57.76792, lon: 40.92689, aliases: ['kostromskaja oblast', 'kostromskaya oblast', 'kostroma oblast', 'костромская область'] },
  { name: 'Sakhalin Oblast', lat: 46.95777, lon: 142.72959, aliases: ['sahalinskaja oblast', 'sakhalinskaya oblast', 'sakhalin oblast', 'sakhalin', 'сахалинская область', 'сахалин'] },
  { name: 'Kirov Oblast', lat: 58.60359, lon: 49.66801, aliases: ['kirovskaja oblast', 'kirovskaya oblast', 'kirov oblast', 'kirov region', 'кировская область'] },
  { name: 'Chuvashia', lat: 56.14628, lon: 47.25108, aliases: ['chuvashskaya respublika', 'chuvashskaja respublika', 'chuvashia', 'чувашия', 'чувашская республика'] },
  { name: 'Khanty-Mansi AO', lat: 61.00318, lon: 69.01891, aliases: ['hanty mansijskij avtonomnyj okrug', 'khanty mansi autonomous okrug', 'khanty mansiysk', 'хмао', 'ханты мансийский автономный округ', 'югра'] },
  { name: 'Yamalo-Nenets AO', lat: 66.52987, lon: 66.61451, aliases: ['jamalo neneckij avtonomnyj okrug', 'yamalo nenets autonomous okrug', 'янао', 'ямало ненецкий автономный округ'] },
  { name: 'Primorsky Krai', lat: 43.11554, lon: 131.88549, aliases: ['primorskij kraj', 'primorskiy kray', 'primorsky krai', 'primorye', 'приморский край', 'приморье'] },
  { name: 'Sakha (Yakutia)', lat: 62.03545, lon: 129.67547, aliases: ['saha respublika', 'sakha respublika', 'sakha republic', 'yakutia', 'republic of sakha', 'якутия', 'республика саха', 'республика саха якутия'] },
  { name: 'Murmansk Oblast', lat: 68.97066, lon: 33.07492, aliases: ['murmanskaja oblast', 'murmanskaya oblast', 'murmansk oblast', 'мурманская область'] },
  { name: 'Tomsk Oblast', lat: 56.48464, lon: 84.94765, aliases: ['tomskaja oblast', 'tomskaya oblast', 'tomsk oblast', 'томская область'] },
  { name: 'Zabaykalsky Krai', lat: 52.03364, lon: 113.50105, aliases: ['zabajkalskij kraj', 'zabaykalskiy kray', 'zabaykalsky krai', 'забайкальский край'] },
  { name: 'Amur Oblast', lat: 50.29064, lon: 127.52717, aliases: ['amurskaja oblast', 'amurskaya oblast', 'amur oblast', 'амурская область'] },
  { name: 'Volgograd Oblast', lat: 48.70805, lon: 44.5133, aliases: ['volgogradskaja oblast', 'volgogradskaya oblast', 'volgograd oblast', 'волгоградская область'] },
  { name: 'Orenburg Oblast', lat: 51.7682, lon: 55.09695, aliases: ['orenburgskaja oblast', 'orenburgskaya oblast', 'orenburg oblast', 'оренбургская область'] },
  { name: 'Udmurtia', lat: 56.8519, lon: 53.21146, aliases: ['udmurtskaja respublika', 'udmurtskaya respublika', 'udmurtia', 'удмуртия', 'удмуртская республика'] },
  { name: 'Yaroslavl Oblast', lat: 57.62607, lon: 39.88445, aliases: ['jaroslavskaja oblast', 'yaroslavskaya oblast', 'yaroslavl oblast', 'ярославская область'] },
  { name: 'Tula Oblast', lat: 54.19312, lon: 37.61735, aliases: ['tulskaja oblast', 'tulskaya oblast', 'tula oblast', 'тульская область'] },
  { name: 'Tver Oblast', lat: 56.85872, lon: 35.9176, aliases: ['tverskaja oblast', 'tverskaya oblast', 'tver oblast', 'тверская область'] },
  { name: 'Lipetsk Oblast', lat: 52.60882, lon: 39.59923, aliases: ['lipeckaja oblast', 'lipetskaya oblast', 'lipetsk oblast', 'липецкая область'] },
  { name: 'Astrakhan Oblast', lat: 46.34761, lon: 48.03018, aliases: ['astrahanskaja oblast', 'astrakhanskaya oblast', 'astrakhan oblast', 'астраханская область'] },
  { name: 'Belgorod Oblast', lat: 50.59541, lon: 36.58728, aliases: ['belgorodskaja oblast', 'belgorodskaya oblast', 'belgorod oblast', 'белгородская область'] },
  { name: 'Kursk Oblast', lat: 51.73085, lon: 36.19265, aliases: ['kurskaja oblast', 'kurskaya oblast', 'kursk oblast', 'курская область'] },
  { name: 'Vladimir Oblast', lat: 56.12906, lon: 40.40663, aliases: ['vladimirskaja oblast', 'vladimirskaya oblast', 'vladimir oblast', 'владимирская область'] },
  { name: 'Vologda Oblast', lat: 59.2205, lon: 39.89152, aliases: ['vologodskaja oblast', 'vologodskaya oblast', 'vologda oblast', 'вологодская область'] },
  { name: 'Ivanovo Oblast', lat: 57.00035, lon: 40.97392, aliases: ['ivanovskaja oblast', 'ivanovskaya oblast', 'ivanovo oblast', 'ивановская область'] },
  { name: 'Kaluga Oblast', lat: 54.51384, lon: 36.26122, aliases: ['kaluzhskaja oblast', 'kaluzhskaya oblast', 'kaluga oblast', 'калужская область'] },
  { name: 'Smolensk Oblast', lat: 54.78263, lon: 32.04529, aliases: ['smolenskaja oblast', 'smolenskaya oblast', 'smolensk oblast', 'смоленская область'] },
  { name: 'Tambov Oblast', lat: 52.72122, lon: 41.45227, aliases: ['tambovskaja oblast', 'tambovskaya oblast', 'tambov oblast', 'тамбовская область'] },
  { name: 'Oryol Oblast', lat: 52.97076, lon: 36.06435, aliases: ['orlovskaja oblast', 'orlovskaya oblast', 'oryol oblast', 'orel oblast', 'орловская область'] },
  { name: 'Novgorod Oblast', lat: 58.52286, lon: 31.26982, aliases: ['novgorodskaja oblast', 'novgorodskaya oblast', 'novgorod oblast', 'новгородская область'] },
  { name: 'Pskov Oblast', lat: 57.81928, lon: 28.33178, aliases: ['pskovskaja oblast', 'pskovskaya oblast', 'pskov oblast', 'псковская область'] },
  { name: 'Kurgan Oblast', lat: 55.44905, lon: 65.34344, aliases: ['kurganskaja oblast', 'kurganskaya oblast', 'kurgan oblast', 'курганская область'] },
  { name: 'Karelia', lat: 61.78502, lon: 34.34688, aliases: ['karelija respublika', 'kareliya respublika', 'karelia', 'republic of karelia', 'карелия', 'республика карелия'] },
  { name: 'Komi', lat: 61.66879, lon: 50.83649, aliases: ['komi respublika', 'komi', 'republic of komi', 'коми', 'республика коми'] },
  { name: 'Mordovia', lat: 54.18743, lon: 45.18394, aliases: ['mordovija respublika', 'mordoviya respublika', 'mordovia', 'мордовия', 'республика мордовия'] },
  { name: 'Mari El', lat: 56.63442, lon: 47.89989, aliases: ['marij el respublika', 'mariy el respublika', 'mari el', 'марий эл', 'республика марий эл'] },
  { name: 'Khakassia', lat: 53.72115, lon: 91.44239, aliases: ['hakasija respublika', 'khakassia', 'хакасия', 'республика хакасия'] },
  { name: 'Tuva', lat: 51.71909, lon: 94.43776, aliases: ['tyva respublika', 'tuva', 'тыва', 'тува', 'республика тыва'] },
  { name: 'Kalmykia', lat: 46.30774, lon: 44.26976, aliases: ['kalmykija respublika', 'kalmykia', 'калмыкия', 'республика калмыкия'] },
  { name: 'Adygea', lat: 44.60983, lon: 40.10065, aliases: ['adygeja respublika', 'adygea', 'адыгея', 'республика адыгея'] },
  { name: 'North Ossetia', lat: 43.02461, lon: 44.68177, aliases: ['severnaja osetija alanija respublika', 'north ossetia', 'северная осетия', 'алания'] },
  { name: 'Kabardino-Balkaria', lat: 43.48526, lon: 43.60708, aliases: ['kabardino balkarskaja respublika', 'kabardino balkaria', 'кабардино балкария'] },
  { name: 'Karachay-Cherkessia', lat: 44.22839, lon: 42.04829, aliases: ['karachaevo cherkesskaja respublika', 'karachay cherkessia', 'карачаево черкесия'] },
  { name: 'Ingushetia', lat: 43.1667, lon: 44.8167, aliases: ['ingushetija respublika', 'ingushetia', 'ингушетия', 'республика ингушетия'] },
  { name: 'Chukotka AO', lat: 64.73366, lon: 177.50892, aliases: ['chukotskij avtonomnyj okrug', 'chukotka', 'чукотка', 'чукотский автономный округ'] },
  { name: 'Nenets AO', lat: 67.63805, lon: 53.00693, aliases: ['neneckij avtonomnyj okrug', 'nenets autonomous okrug', 'ненецкий автономный округ'] },
  { name: 'Jewish AO', lat: 48.79458, lon: 132.92175, aliases: ['evrejskaja avtonomnaja oblast', 'jewish autonomous oblast', 'еврейская автономная область', 'еао'] }
];

const REGION_BY_ALIAS = new Map<string, RegionLocation>();
for (const entry of RUSSIAN_REGIONS) {
  const loc: RegionLocation = { name: entry.name, lat: entry.lat, lon: entry.lon };
  for (const alias of entry.aliases) {
    REGION_BY_ALIAS.set(normalize(alias), loc);
  }
}

export function resolveRussianRegionLocation(station: {
  country?: string;
  countrycode?: string;
  state?: string;
}): RegionLocation | null {
  if (!isRussianStation(station)) return null;
  const raw = (station.state || '').trim();
  if (!raw) return null;
  const normalized = normalize(raw);
  if (!normalized || REJECTED_REGIONS.has(normalized)) return null;
  const direct = REGION_BY_ALIAS.get(normalized);
  if (direct) return direct;
  // Handle compound state strings such as "The Russian Federation,Moscow (Russia)" or "Ufa , Republic of Bashkortostan".
  for (const part of raw.split(',')) {
    const partKey = normalize(part);
    if (!partKey || REJECTED_REGIONS.has(partKey)) continue;
    const hit = REGION_BY_ALIAS.get(partKey);
    if (hit) return hit;
  }
  return null;
}

// Curated, unambiguous Russian city patterns found inside station names when
// broadcasters leave both coordinates and `state` blank (e.g. "Comedy Radio Irkutsk",
// "Радио Шансон Самара 96.3 FM"). Intentionally excludes ambiguous personal names
// like Владимир, Киров, Орёл, Пушкин, Роман.
type NameCityEntry = { city: CityLocation; pattern: RegExp };

const RUSSIAN_NAME_CITIES: readonly NameCityEntry[] = [
  { city: { geonameId: 498817, name: 'Saint Petersburg', lat: 59.93863, lon: 30.31413 }, pattern: /(?:^|[^\p{L}])(?:санкт[\s-]?петербург\p{L}*|saint[\s-]?petersburg|st\.?\s*petersburg|питер(?:\s+fm|\s+фм)?|spb)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 524901, name: 'Moscow', lat: 55.75204, lon: 37.61781 }, pattern: /(?:^|[^\p{L}])(?:москв[аеиуы]\p{L}*|moscow)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1496747, name: 'Novosibirsk', lat: 55.00835, lon: 82.93573 }, pattern: /(?:^|[^\p{L}])(?:новосибирск\p{L}*|novosibirsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1486209, name: 'Yekaterinburg', lat: 56.83893, lon: 60.6057 }, pattern: /(?:^|[^\p{L}])(?:екатеринбург\p{L}*|y?ekaterinburg)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 551487, name: 'Kazan', lat: 55.79613, lon: 49.10641 }, pattern: /(?:^|[^\p{L}])(?:казан[ьие]\p{L}*|kazan)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 520555, name: 'Nizhny Novgorod', lat: 56.32689, lon: 44.00599 }, pattern: /(?:^|[^\p{L}])(?:нижн(?:ий|его|ем)\s+новгород\p{L}*|nizhny\s+novgorod|nizhniy\s+novgorod)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1508291, name: 'Chelyabinsk', lat: 55.16444, lon: 61.43684 }, pattern: /(?:^|[^\p{L}])(?:челябинск\p{L}*|chelyabinsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 499099, name: 'Samara', lat: 53.19588, lon: 50.1002 }, pattern: /(?:^|[^\p{L}])(?:самар[аеуы]\p{L}*|samara)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1496153, name: 'Omsk', lat: 54.98848, lon: 73.32424 }, pattern: /(?:^|[^\p{L}])(?:омск\p{L}*|omsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 501175, name: 'Rostov-on-Don', lat: 47.23571, lon: 39.7015 }, pattern: /(?:^|[^\p{L}])(?:ростов[\s-]на[\s-]дону|ростов(?!\s+велик)|rostov[\s-]on[\s-]don|rostov)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 479561, name: 'Ufa', lat: 54.73876, lon: 55.97206 }, pattern: /(?:^|[^\p{L}])(?:уфа|уфе|уфы|ufa)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1502026, name: 'Krasnoyarsk', lat: 56.01528, lon: 92.89325 }, pattern: /(?:^|[^\p{L}])(?:красноярск\p{L}*|krasnoyarsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 472045, name: 'Voronezh', lat: 51.66833, lon: 39.19204 }, pattern: /(?:^|[^\p{L}])(?:воронеж\p{L}*|voronezh)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 511196, name: 'Perm', lat: 58.01046, lon: 56.22944 }, pattern: /(?:^|[^\p{L}])(?:перм[ьи]\p{L}*|perm)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 472757, name: 'Volgograd', lat: 48.70805, lon: 44.5133 }, pattern: /(?:^|[^\p{L}])(?:волгоград\p{L}*|volgograd)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 542420, name: 'Krasnodar', lat: 45.03547, lon: 38.97531 }, pattern: /(?:^|[^\p{L}])(?:краснодар\p{L}*|krasnodar)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 498677, name: 'Saratov', lat: 51.53356, lon: 46.03426 }, pattern: /(?:^|[^\p{L}])(?:саратов\p{L}*|saratov)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1488754, name: 'Tyumen', lat: 57.15298, lon: 65.54123 }, pattern: /(?:^|[^\p{L}])(?:тюмен[ьи]\p{L}*|tyumen)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 482283, name: 'Tolyatti', lat: 53.50784, lon: 49.42039 }, pattern: /(?:^|[^\p{L}])(?:тольятти|tolyatti|togliatti)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 554840, name: 'Izhevsk', lat: 56.8519, lon: 53.21146 }, pattern: /(?:^|[^\p{L}])(?:ижевск\p{L}*|izhevsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1510853, name: 'Barnaul', lat: 53.35478, lon: 83.76978 }, pattern: /(?:^|[^\p{L}])(?:барнаул\p{L}*|barnaul)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 479123, name: 'Ulyanovsk', lat: 54.31419, lon: 48.40313 }, pattern: /(?:^|[^\p{L}])(?:ульяновск\p{L}*|ulyanovsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2023469, name: 'Irkutsk', lat: 52.28697, lon: 104.30502 }, pattern: /(?:^|[^\p{L}])(?:иркутск\p{L}*|irkutsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2022890, name: 'Khabarovsk', lat: 48.48022, lon: 135.07192 }, pattern: /(?:^|[^\p{L}])(?:хабаровск\p{L}*|khabarovsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 468902, name: 'Yaroslavl', lat: 57.62607, lon: 39.88445 }, pattern: /(?:^|[^\p{L}])(?:ярославл[ья]\p{L}*|yaroslavl)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2013348, name: 'Vladivostok', lat: 43.11554, lon: 131.88549 }, pattern: /(?:^|[^\p{L}])(?:владивосток\p{L}*|vladivostok)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 532096, name: 'Makhachkala', lat: 42.98491, lon: 47.50472 }, pattern: /(?:^|[^\p{L}])(?:махачкал[аеы]\p{L}*|makhachkala)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1489425, name: 'Tomsk', lat: 56.48464, lon: 84.94765 }, pattern: /(?:^|[^\p{L}])(?:томск\p{L}*|tomsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 515003, name: 'Orenburg', lat: 51.7682, lon: 55.09695 }, pattern: /(?:^|[^\p{L}])(?:оренбург\p{L}*|orenburg)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1503901, name: 'Kemerovo', lat: 55.35497, lon: 86.08731 }, pattern: /(?:^|[^\p{L}])(?:кемерово|kemerovo)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1496990, name: 'Novokuznetsk', lat: 53.75755, lon: 87.13604 }, pattern: /(?:^|[^\p{L}])(?:новокузнецк\p{L}*|novokuznetsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 500096, name: 'Ryazan', lat: 54.62922, lon: 39.73638 }, pattern: /(?:^|[^\p{L}])(?:рязан[ьи]\p{L}*|ryazan)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 580497, name: 'Astrakhan', lat: 46.34761, lon: 48.03018 }, pattern: /(?:^|[^\p{L}])(?:астрахан[ьи]\p{L}*|astrakhan)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 511565, name: 'Penza', lat: 53.19504, lon: 45.01832 }, pattern: /(?:^|[^\p{L}])(?:пенз[аеы]\p{L}*|penza)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 535121, name: 'Lipetsk', lat: 52.60882, lon: 39.59923 }, pattern: /(?:^|[^\p{L}])(?:липецк\p{L}*|lipetsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 480562, name: 'Tula', lat: 54.19312, lon: 37.61735 }, pattern: /(?:^|[^\p{L}])(?:тула|туле|тулы|tula)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 554234, name: 'Kaliningrad', lat: 54.70639, lon: 20.51102 }, pattern: /(?:^|[^\p{L}])(?:калининград\p{L}*|kaliningrad)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 538560, name: 'Kursk', lat: 51.73085, lon: 36.19265 }, pattern: /(?:^|[^\p{L}])(?:курск\p{L}*|kursk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 491422, name: 'Sochi', lat: 43.58547, lon: 39.72309 }, pattern: /(?:^|[^\p{L}])(?:сочи|sochi)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 487846, name: 'Stavropol', lat: 45.04452, lon: 41.96908 }, pattern: /(?:^|[^\p{L}])(?:ставропол[ья]\p{L}*|stavropol)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2014407, name: 'Ulan-Ude', lat: 51.83351, lon: 107.58413 }, pattern: /(?:^|[^\p{L}])(?:улан[\s-]удэ|ulan[\s-]ude)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 480060, name: 'Tver', lat: 56.85872, lon: 35.9176 }, pattern: /(?:^|[^\p{L}])(?:твер[ьи]\p{L}*|tver)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 532288, name: 'Magnitogorsk', lat: 53.40717, lon: 58.97914 }, pattern: /(?:^|[^\p{L}])(?:магнитогорск\p{L}*|magnitogorsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 555312, name: 'Ivanovo', lat: 57.00035, lon: 40.97392 }, pattern: /(?:^|[^\p{L}])(?:иваново|ivanovo)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 571476, name: 'Bryansk', lat: 53.24356, lon: 34.36341 }, pattern: /(?:^|[^\p{L}])(?:брянск\p{L}*|bryansk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 578072, name: 'Belgorod', lat: 50.59541, lon: 36.58728 }, pattern: /(?:^|[^\p{L}])(?:белгород\p{L}*|belgorod)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 1490624, name: 'Surgut', lat: 61.25403, lon: 73.39622 }, pattern: /(?:^|[^\p{L}])(?:сургут\p{L}*|surgut)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2025339, name: 'Chita', lat: 52.03364, lon: 113.50105 }, pattern: /(?:^|[^\p{L}])(?:чита|чите|читы|chita)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 581049, name: 'Arkhangelsk', lat: 64.53991, lon: 40.51576 }, pattern: /(?:^|[^\p{L}])(?:архангельск\p{L}*|arkhangelsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 491687, name: 'Smolensk', lat: 54.78263, lon: 32.04529 }, pattern: /(?:^|[^\p{L}])(?:смоленск\p{L}*|smolensk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 553915, name: 'Kaluga', lat: 54.51384, lon: 36.26122 }, pattern: /(?:^|[^\p{L}])(?:калуг[аеуы]\p{L}*|kaluga)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 498698, name: 'Saransk', lat: 54.18743, lon: 45.18394 }, pattern: /(?:^|[^\p{L}])(?:саранск\p{L}*|saransk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2013159, name: 'Yakutsk', lat: 62.03545, lon: 129.67547 }, pattern: /(?:^|[^\p{L}])(?:якутск\p{L}*|yakutsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 558418, name: 'Grozny', lat: 43.31778, lon: 45.69491 }, pattern: /(?:^|[^\p{L}])(?:грозн(?:ый|ом|ого)|grozny)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 543878, name: 'Kostroma', lat: 57.76792, lon: 40.92689 }, pattern: /(?:^|[^\p{L}])(?:костром[аеуы]\p{L}*|kostroma)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 509820, name: 'Petrozavodsk', lat: 61.78502, lon: 34.34688 }, pattern: /(?:^|[^\p{L}])(?:петрозаводск\p{L}*|petrozavodsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 524305, name: 'Murmansk', lat: 68.97066, lon: 33.07492 }, pattern: /(?:^|[^\p{L}])(?:мурманск\p{L}*|murmansk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 484646, name: 'Tambov', lat: 52.72122, lon: 41.45227 }, pattern: /(?:^|[^\p{L}])(?:тамбов\p{L}*|tambov)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 518255, name: 'Novorossiysk', lat: 44.72348, lon: 37.76897 }, pattern: /(?:^|[^\p{L}])(?:новороссийск\p{L}*|novorossiysk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 485239, name: 'Syktyvkar', lat: 61.66879, lon: 50.83649 }, pattern: /(?:^|[^\p{L}])(?:сыктывкар\p{L}*|syktyvkar)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 504341, name: 'Pskov', lat: 57.81928, lon: 28.33178 }, pattern: /(?:^|[^\p{L}])(?:псков\p{L}*|pskov)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 569696, name: 'Cheboksary', lat: 56.14628, lon: 47.25108 }, pattern: /(?:^|[^\p{L}])(?:чебоксар\p{L}*|cheboksary)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2122104, name: 'Petropavlovsk-Kamchatsky', lat: 53.03702, lon: 158.65591 }, pattern: /(?:^|[^\p{L}])(?:петропавловск[\s-]камчатск\p{L}*|petropavlovsk[\s-]kamchatsky)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2119447, name: 'Yuzhno-Sakhalinsk', lat: 46.95777, lon: 142.72959 }, pattern: /(?:^|[^\p{L}])(?:южно[\s-]сахалинск\p{L}*|yuzhno[\s-]sakhalinsk)(?:$|[^\p{L}])/iu },
  { city: { geonameId: 2123628, name: 'Magadan', lat: 59.56115, lon: 150.83014 }, pattern: /(?:^|[^\p{L}])(?:магадан\p{L}*|magadan)(?:$|[^\p{L}])/iu }
];

export function resolveRussianStationNameCity(station: {
  country?: string;
  countrycode?: string;
  state?: string;
  name?: string;
}): CityLocation | null {
  if (!isRussianStation(station)) return null;
  // Only inspect station name when `state` provides no usable clue.
  if ((station.state || '').trim()) return null;
  const name = (station.name || '').trim();
  if (!name) return null;
  for (const entry of RUSSIAN_NAME_CITIES) {
    if (entry.pattern.test(name)) return entry.city;
  }
  return null;
}
