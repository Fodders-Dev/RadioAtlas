import type { StationLite } from '../types';

/**
 * Tokens that identify religious preaching/sermons, pure news/talk radio,
 * or novelty/meme spoofs unsuitable for the default editorial "Открывайте музыку"
 * ("Discover music") showcase on cold-start Calm surfaces.
 *
 * Users can ALWAYS find and play any of these stations via Search, Globe,
 * Favorites, Recent, or Playlists; this filter applies strictly to unprompted
 * music showcase slots and genre crossroads.
 */
const RELIGIOUS_OR_SERMON_PATTERN =
  /\b(christian|christianity|gospel|religious|religion|bible|biblical|sermon|sermons|catholic|vatican|islamic|islam|quran|koran|worship|praise|preach|preaching|ministry|ministries|adventist|evangelical|orthodox|ewtn|bethel|espiritual|cristiana|cristiano|evangelho|gospel\s*music)\b|(?:православ|христиан|церков|проповед|евангел|библия|коран|ислам|ορθοδοξ|εκκλησ|χριστιαν)/i;

const SPOOF_OR_MEME_PATTERN =
  /\b(gachi|gachimuchi|gachibass|right\s*version|ass\s*we\s*can|billy\s*herrington|meme\s*radio)\b/i;

const PURE_TALK_OR_NEWS_TAG_PATTERN =
  /\b(news|talk|speech|spoken|spoken\s*word|politics|political|parliament|scanner|weather|traffic|audiobook|comedy\s*talk|public\s*talk)\b/i;

const PURE_TALK_OR_NEWS_NAME_PATTERN =
  /\b(france\s*info|bbc\s*world\s*service|bbc\s*radio\s*4\b|rfi\s*afrique|npr\s*news|bloomberg\s*radio|c-span|infowars|deutschlandfunk\b|raisport|nhk\s*world)\b|(?:вести\s*фм|коммерсантъ\s*fm|эхо\s*москвы|говорит\s*москва|радио\s*маяк|радио\s*россии|радио\s*комсомольская\s*правда|nhkワールド)/i;

const POSITIVE_MUSIC_TAG_PATTERN =
  /\b(music|pop|rock|jazz|blues|ambient|chill|chillout|lounge|electronic|electro|house|techno|trance|dance|disco|classical|opera|piano|instrumental|folk|indie|alternative|soul|funk|rnb|r&b|hip\s*hop|hiphop|rap|metal|punk|reggae|dub|ska|latin|salsa|bossa|samba|world|afrobeat|synth|synthwave|vaporwave|lofi|lo-fi|downtempo|drum\s*and\s*bass|dnb|jungle|acoustic|country|bluegrass|soundtrack|soundtracks|ost|anime|jpop|j-pop|kpop|k-pop|citypop|city\s*pop|groove|oldies|60s|70s|80s|90s|00s|hits|club|synthpop|eurodance|relax|bollywood)\b/i;

const splitTags = (raw: string | undefined | null): string[] =>
  (raw || '')
    .split(/[,;|/+]+/)
    .map((part) => part.trim())
    .filter(Boolean);

export const isMusicShowcaseStation = (
  station: Pick<StationLite, 'name' | 'tags' | 'country'>,
  options?: { allowTalk?: boolean }
): boolean => {
  const name = (station.name || '').trim();
  const tags = (station.tags || '').trim();
  const haystack = `${name} ${tags}`;

  if (!name) return false;
  if (SPOOF_OR_MEME_PATTERN.test(haystack)) return false;
  if (RELIGIOUS_OR_SERMON_PATTERN.test(haystack)) return false;

  // Reject obvious fake Antarctica meme entries that slip into Radio Browser with spoof tags
  if (/^antarctica$/i.test((station.country || '').trim()) && !/research|mcmurdo|antarctic/i.test(name)) {
    return false;
  }

  if (!options?.allowTalk) {
    if (PURE_TALK_OR_NEWS_NAME_PATTERN.test(name)) return false;
    const hasTalkTag = PURE_TALK_OR_NEWS_TAG_PATTERN.test(tags);
    const hasMusicTag = POSITIVE_MUSIC_TAG_PATTERN.test(tags);
    if (hasTalkTag && !hasMusicTag) return false;
  }

  return true;
};

const GENRE_MATCH_ALIASES: Record<string, RegExp> = {
  jazz: /\b(jazz|smooth\s*jazz|bebop|swing|bossa|nu\s*jazz|acid\s*jazz|fusion)\b/i,
  ambient: /\b(ambient|drone|chillout|chill|downtempo|space\s*music|atmospheric|new\s*age)\b/i,
  classical: /\b(classical|baroque|symphony|orchestra|opera|chamber|piano\s*solo|neoclassical)\b/i,
  electronic: /\b(electronic|electro|house|techno|trance|synth|synthwave|idm|edm|electronica|drum\s*and\s*bass|dnb|dubstep)\b/i,
  rock: /\b(rock|indie\s*rock|classic\s*rock|alt\s*rock|alternative|post-punk|grunge|hard\s*rock|prog)\b/i,
  folk: /\b(folk|acoustic|americana|singer-songwriter|celtic|traditional|world\s*folk|bluegrass)\b/i,
  pop: /\b(pop|synthpop|indie\s*pop|dance\s*pop|jpop|j-pop|kpop|k-pop|citypop|city\s*pop|hits)\b/i,
  hiphop: /\b(hip\s*hop|hiphop|hip-hop|rap|boom\s*bap|trap|rnb|r&b|beats|lofi\s*hip\s*hop)\b/i,
  soul: /\b(soul|funk|motown|rnb|r&b|neo\s*soul|disco|groove)\b/i
};

export const matchesExactMusicalTag = (
  station: Pick<StationLite, 'name' | 'tags' | 'country'>,
  requestedTag: string
): boolean => {
  const normalized = requestedTag.trim().toLowerCase();
  if (!normalized) return isMusicShowcaseStation(station);

  const isTalkQuery = /^(news|talk|speech|sport|sports)$/i.test(normalized);
  if (!isMusicShowcaseStation(station, { allowTalk: isTalkQuery })) {
    return false;
  }

  const tags = (station.tags || '').toLowerCase();
  const name = (station.name || '').toLowerCase();
  const aliasPattern = GENRE_MATCH_ALIASES[normalized];
  if (aliasPattern) {
    return aliasPattern.test(tags) || aliasPattern.test(name);
  }

  const tagList = splitTags(tags);
  return tagList.some((tag) => tag === normalized || tag.includes(normalized)) || name.includes(normalized);
};

const RU_TAG_LABELS: Record<string, string> = {
  pop: 'Поп',
  'pop music': 'Поп',
  'pop rock': 'Поп-рок',
  'pop-rock': 'Поп-рок',
  'dance pop': 'Дэнс-поп',
  synthpop: 'Синти-поп',
  'synth-pop': 'Синти-поп',
  'top 40': 'Хиты',
  'top hits': 'Хиты',
  'all hits': 'Хиты',
  'classic hits': 'Классика хитов',
  hits: 'Хиты',
  chart: 'Чарты',
  charts: 'Чарты',
  rock: 'Рок',
  'classic rock': 'Классический рок',
  'hard rock': 'Хард-рок',
  'soft rock': 'Софт-рок',
  'prog rock': 'Прог-рок',
  progressive: 'Прогрессив',
  prog: 'Прог',
  'post-punk': 'Пост-панк',
  'new wave': 'Нью-вейв',
  grunge: 'Гранж',
  'alternative rock': 'Альтернатива',
  alternative: 'Альтернатива',
  indie: 'Инди',
  'indie rock': 'Инди-рок',
  'indie pop': 'Инди-поп',
  jazz: 'Джаз',
  'smooth jazz': 'Смуз-джаз',
  smooth: 'Смуз',
  bebop: 'Бибоп',
  swing: 'Свинг',
  'acid jazz': 'Эйсид-джаз',
  'nu jazz': 'Ню-джаз',
  fusion: 'Фьюжн',
  bossa: 'Босса-нова',
  'bossa nova': 'Босса-нова',
  blues: 'Блюз',
  ambient: 'Эмбиент',
  'ambient music': 'Эмбиент',
  chill: 'Чилл',
  'chill music': 'Чилл',
  chillout: 'Чиллаут',
  relax: 'Релакс',
  relaxation: 'Релакс',
  'easy listening': 'Лёгкая музыка',
  'adult contemporary': 'Лёгкая музыка',
  sleep: 'Для сна',
  meditation: 'Медитация',
  study: 'Для фокуса',
  focus: 'Для фокуса',
  lounge: 'Лаунж',
  downtempo: 'Даунтемпо',
  lofi: 'Лоу-фай',
  'lo-fi': 'Лоу-фай',
  'lofi hip hop': 'Лоу-фай',
  'lo-fi hip hop': 'Лоу-фай',
  electronic: 'Электроника',
  electronica: 'Электроника',
  electro: 'Электро',
  club: 'Клубная',
  'club music': 'Клубная',
  house: 'Хаус',
  'house music': 'Хаус',
  'deep house': 'Дип-хаус',
  'tech house': 'Тек-хаус',
  minimal: 'Минимал',
  techno: 'Техно',
  trance: 'Транс',
  'trance music': 'Транс',
  psytrance: 'Псай-транс',
  dance: 'Танцевальная',
  'dance music': 'Танцевальная',
  eurodance: 'Евродэнс',
  party: 'Вечеринка',
  workout: 'Для спорта',
  edm: 'EDM',
  disco: 'Диско',
  synthwave: 'Синтвейв',
  vaporwave: 'Вейпорвейв',
  dubstep: 'Дабстеп',
  'drum and bass': 'Драм-н-бейс',
  'drum & bass': 'Драм-н-бейс',
  'drum n bass': 'Драм-н-бейс',
  dnb: 'Драм-н-бейс',
  'd&b': 'Драм-н-бейс',
  jungle: 'Джангл',
  bossanova: 'Босса-нова',
  chanson: 'Шансон',
  shanson: 'Шансон',
  chiptune: 'Чиптюн',
  retrowave: 'Ретровейв',
  traditional: 'Традиционная',
  ethnic: 'Этно',
  classical: 'Классика',
  'classical music': 'Классика',
  baroque: 'Барокко',
  symphony: 'Симфония',
  orchestra: 'Оркестр',
  opera: 'Опера',
  piano: 'Фортепиано',
  instrumental: 'Инструментал',
  'instrumental music': 'Инструментал',
  folk: 'Фолк',
  celtic: 'Кельтская',
  bluegrass: 'Блюграсс',
  americana: 'Американа',
  acoustic: 'Акустика',
  country: 'Кантри',
  world: 'Мировая музыка',
  'world music': 'Мировая музыка',
  international: 'Мировая музыка',
  variety: 'Разное',
  eclectic: 'Эклектика',
  mix: 'Микс',
  afrobeat: 'Афробит',
  bollywood: 'Болливуд',
  japanese: 'Японская',
  'japanese music': 'Японская',
  anime: 'Аниме',
  turkish: 'Турецкая',
  'turkish pop': 'Турецкий поп',
  french: 'Французская',
  italian: 'Итальянская',
  spanish: 'Испанская',
  german: 'Немецкая',
  russian: 'Русская',
  greek: 'Греческая',
  arabic: 'Арабская',
  soul: 'Соул',
  funk: 'Фанк',
  groove: 'Грув',
  rhythm: 'Ритм',
  'rhythm and blues': 'R&B',
  'rhythm & blues': 'R&B',
  'love songs': 'Романтика',
  christmas: 'Праздничная',
  rnb: 'R&B',
  'r&b': 'R&B',
  'hip hop': 'Хип-хоп',
  hiphop: 'Хип-хоп',
  'hip-hop': 'Хип-хоп',
  rap: 'Рэп',
  trap: 'Трэп',
  metal: 'Метал',
  'heavy metal': 'Хэви-метал',
  'black metal': 'Блэк-метал',
  'death metal': 'Дэт-метал',
  'thrash metal': 'Трэш-метал',
  punk: 'Панк',
  ska: 'Ска',
  reggae: 'Регги',
  dub: 'Даб',
  latin: 'Латино',
  salsa: 'Сальса',
  samba: 'Самба',
  jpop: 'J-Pop',
  'j-pop': 'J-Pop',
  kpop: 'K-Pop',
  'k-pop': 'K-Pop',
  citypop: 'Сити-поп',
  'city pop': 'Сити-поп',
  night: 'Ночной эфир',
  drive: 'Драйв',
  industrial: 'Индастриал',
  oldies: 'Ретро',
  retro: 'Ретро',
  '50s': '50-е',
  '60s': '60-е',
  '70s': '70-е',
  '80s': '80-е',
  '90s': '90-е',
  '00s': '2000-е',
  '2000s': '2000-е',
  '2010s': '2010-е',
  soundtrack: 'Саундтреки',
  soundtracks: 'Саундтреки',
  'movie soundtracks': 'Саундтреки',
  movies: 'Киномузыка',
  ost: 'Саундтреки',
  gaming: 'Игровая музыка',
  'video game': 'Игровая музыка',
  videogame: 'Игровая музыка',
  music: 'Музыка',
  news: 'Новости',
  talk: 'Разговорное',
  speech: 'Разговорное',
  sport: 'Спорт',
  sports: 'Спорт',
  culture: 'Культура',
  public: 'Общественное',
  'public radio': 'Общественное',
  christian: 'Христианское',
  gospel: 'Госпел',
  religious: 'Религия',
  catholic: 'Католическое'
};

const GENERIC_SKIP_TAGS = new Set([
  'radio',
  'fm',
  'am',
  'dab',
  'dab+',
  'online',
  'stream',
  'streaming',
  'live',
  'internet radio',
  'webradio',
  'web radio',
  'mp3',
  'aac',
  'aacp',
  'ogg',
  'flac',
  'wma',
  'hls',
  'm3u',
  'm3u8',
  'pls',
  'shoutcast',
  'icecast',
  'hd',
  'hq',
  'lq',
  'stereo',
  'various',
  'various artists',
  'misc',
  'miscellaneous',
  'other',
  'unknown',
  'default'
]);

const expandSpaceSeparatedDump = (part: string): string[] => {
  const cleaned = part.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];
  const lower = cleaned.toLowerCase();
  if (RU_TAG_LABELS[lower] || GENERIC_SKIP_TAGS.has(lower)) {
    return [cleaned];
  }
  const words = cleaned.split(' ');
  if (words.length < 3) {
    return [cleaned];
  }
  // Radio Browser often stores unpunctuated tag dumps like
  // "club dance electronic house trance". Split them when they contain known tokens.
  const hasKnownToken = words.some((word, index) => {
    const w = word.toLowerCase();
    const pair = index + 1 < words.length ? `${w} ${words[index + 1]!.toLowerCase()}` : '';
    return Boolean(RU_TAG_LABELS[w] || GENERIC_SKIP_TAGS.has(w) || (pair && RU_TAG_LABELS[pair]));
  });
  if (!hasKnownToken) {
    return [cleaned];
  }
  const tokens: string[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const current = words[i]!;
    const next = words[i + 1];
    if (next) {
      const pairKey = `${current.toLowerCase()} ${next.toLowerCase()}`;
      if (RU_TAG_LABELS[pairKey] || GENERIC_SKIP_TAGS.has(pairKey)) {
        tokens.push(`${current} ${next}`);
        i += 1;
        continue;
      }
    }
    tokens.push(current);
  }
  return tokens;
};

const foldIdentity = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export const localizeTagLabel = (rawTag: string, locale: string): string => {
  const cleaned = rawTag.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const key = cleaned.toLowerCase();
  if (locale.toLowerCase().startsWith('ru')) {
    const mapped = RU_TAG_LABELS[key];
    if (mapped) return mapped;
  }
  return cleaned.length <= 4 && /^[a-z0-9&+-]+$/i.test(cleaned)
    ? cleaned
    : cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};

export const formatLocalizedStationTags = (
  rawTags: string | undefined | null,
  locale: string,
  maxCount = 2,
  stationName?: string,
  focusTags?: readonly string[]
): string[] => {
  const rawParts = splitTags(rawTags).flatMap(expandSpaceSeparatedDump);
  const focusNormalized = focusTags?.length
    ? focusTags.map((t) => foldIdentity(t)).filter(Boolean)
    : null;
  const parts = focusNormalized?.length
    ? [...rawParts].sort((a, b) => {
        const fa = foldIdentity(a);
        const fb = foldIdentity(b);
        const hitA = focusNormalized.some((f) => fa === f || ` ${fa} `.includes(` ${f} `)) ? 0 : 1;
        const hitB = focusNormalized.some((f) => fb === f || ` ${fb} `.includes(` ${f} `)) ? 0 : 1;
        return hitA - hitB;
      })
    : rawParts;
  const foldedStation = stationName ? foldIdentity(stationName) : '';
  const stationWords = foldedStation ? new Set(foldedStation.split(' ').filter((w) => w.length >= 3)) : null;
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of parts) {
    const normalizedKey = part.toLowerCase();
    if (GENERIC_SKIP_TAGS.has(normalizedKey)) continue;
    if (normalizedKey.length < 2 || /^\d+\s*(?:k|kb|kbps)?$/i.test(normalizedKey)) continue;

    // Skip self-referential station brand echoes (e.g. "Радио Ваня" tagged "радио ваня", or "ERT Kosmos" tagged "ert")
    if (foldedStation && !RU_TAG_LABELS[normalizedKey]) {
      const foldedTag = foldIdentity(part);
      if (foldedTag && (foldedTag === foldedStation || (foldedTag.length <= 5 && stationWords?.has(foldedTag)))) {
        continue;
      }
    }

    const label = localizeTagLabel(part, locale);
    if (!label) continue;
    const dedupeKey = label.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(label);
    if (result.length >= maxCount) break;
  }

  return result;
};

export type ShowcaseScorableStation = Pick<StationLite, 'name' | 'tags' | 'country'> &
  Partial<Pick<StationLite, 'url' | 'url_resolved' | 'favicon' | 'stationArtwork' | 'bitrate'>>;

/**
 * Pure quality score for selecting the cold-start "Golden Start" hero offer.
 * Prefers genuine HTTPS music stations that carry recognizable musical genre tags,
 * clean titles, and localized country context so the first impression is never
 * a blank untagged card or a dead HTTP stream.
 */
export const scoreMusicShowcaseStation = (station: ShowcaseScorableStation): number => {
  if (!isMusicShowcaseStation(station)) return -1000;

  let score = 0;
  const streamUrl = (station.url_resolved || station.url || '').trim();
  const tags = (station.tags || '').trim();
  const name = (station.name || '').trim();
  const country = (station.country || '').trim();
  const art = (station.stationArtwork || station.favicon || '').trim();

  if (streamUrl.startsWith('https://')) score += 30;
  else if (streamUrl.startsWith('http://')) score += 5;

  if (POSITIVE_MUSIC_TAG_PATTERN.test(tags)) score += 30;
  const cleanTags = formatLocalizedStationTags(tags, 'ru', 2, name);
  if (cleanTags.length >= 2) score += 15;
  else if (cleanTags.length === 1) score += 10;

  if (country.length > 0) score += 10;
  if (art.startsWith('https://')) score += 8;
  if ((station.bitrate || 0) >= 96) score += 5;
  if (name.length < 3 || /^[\d\W_]+$/.test(name)) score -= 20;

  return score;
};

const RU_CONTINENT_LABELS: Record<string, string> = {
  europe: 'Европа',
  'north america': 'Северная Америка',
  'south america': 'Южная Америка',
  asia: 'Азия',
  africa: 'Африка',
  oceania: 'Океания',
  'middle east': 'Ближний Восток',
  'central america': 'Центральная Америка',
  caribbean: 'Карибы',
  other: 'Другие'
};

export const localizeContinentLabel = (continent: string, locale: string): string => {
  const trimmed = continent.trim();
  if (!trimmed) return '';
  if (locale.toLowerCase().startsWith('ru')) {
    const mapped = RU_CONTINENT_LABELS[trimmed.toLowerCase()];
    if (mapped) return mapped;
  }
  return trimmed;
};
