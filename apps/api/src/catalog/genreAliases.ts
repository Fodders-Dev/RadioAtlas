// Bidirectional RU/EN genre alias & relevance helpers for catalog search.
// Ensures any genre label shown in the UI (e.g. «Драм-н-бейс», «Хип-хоп»,
// «Босса-нова», «80-е») resolves to the matching Radio Browser tags regardless
// of spelling, hyphens, Cyrillic ё/е, or language.

export type GenreAliasGroup = {
  canonical: string;
  exactTags: readonly string[];
  queryAliases: readonly string[];
  relatedTags?: readonly string[];
};

export const normalizeGenreLookup = (value: string): string =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}&+]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const collapseTagForMatch = (value: string): string =>
  normalizeGenreLookup(value).replace(/\s+/g, ' ');

export const GENRE_ALIAS_GROUPS: readonly GenreAliasGroup[] = [
  {
    canonical: 'drumAndBass',
    exactTags: ['drum and bass', 'drum & bass', 'drum n bass', 'drum bass', 'dnb', 'd&b', 'jungle', 'liquid', 'liquid dnb'],
    queryAliases: ['драм н бейс', 'драм н бэйс', 'днб', 'джангл', 'ликвид', 'drumandbass']
  },
  {
    canonical: 'hipHop',
    exactTags: ['hip hop', 'hiphop', 'hip hop rap', 'old school hip hop'],
    queryAliases: ['хип хоп', 'хипхоп'],
    relatedTags: ['rap', 'trap', 'rnb', 'r&b']
  },
  {
    canonical: 'rap',
    exactTags: ['rap', 'rap music', 'trap'],
    queryAliases: ['рэп', 'реп', 'трэп'],
    relatedTags: ['hip hop', 'hiphop']
  },
  {
    canonical: 'metal',
    exactTags: ['metal', 'heavy metal', 'death metal', 'black metal', 'thrash metal', 'symphonic metal', 'nu metal', 'metalcore'],
    queryAliases: ['метал', 'металл', 'хэви метал', 'хеви метал', 'блэк метал', 'дэт метал', 'трэш метал', 'ню метал', 'металкор']
  },
  {
    canonical: 'bossaNova',
    exactTags: ['bossa nova', 'bossanova', 'bossa'],
    queryAliases: ['босса нова', 'босанова', 'боссанова']
  },
  {
    canonical: 'pop',
    exactTags: ['pop', 'pop music', 'popmusic', 'dance pop', 'pop rock'],
    queryAliases: ['поп', 'поп музыка', 'попса', 'дэнс поп', 'поп рок']
  },
  {
    canonical: 'rock',
    exactTags: ['rock', 'rock music'],
    queryAliases: ['рок', 'рок музыка'],
    relatedTags: ['classic rock', 'hard rock', 'alternative', 'indie rock', 'punk']
  },
  {
    canonical: 'classicRock',
    exactTags: ['classic rock', 'classicrock', 'album rock'],
    queryAliases: ['классический рок', 'классик рок']
  },
  {
    canonical: 'hardRock',
    exactTags: ['hard rock', 'hardrock'],
    queryAliases: ['хард рок']
  },
  {
    canonical: 'punk',
    exactTags: ['punk', 'punk rock', 'pop punk', 'post punk'],
    queryAliases: ['панк', 'панк рок', 'пост панк', 'поп панк']
  },
  {
    canonical: 'alternative',
    exactTags: ['alternative', 'alternative rock', 'alt rock', 'grunge'],
    queryAliases: ['альтернатива', 'альтернативный рок', 'альт рок', 'гранж']
  },
  {
    canonical: 'indie',
    exactTags: ['indie', 'indie rock', 'indie pop'],
    queryAliases: ['инди', 'инди рок', 'инди поп']
  },
  {
    canonical: 'classical',
    exactTags: ['classical', 'classical music', 'baroque', 'symphony', 'orchestra', 'orchestral', 'chamber'],
    queryAliases: ['классика', 'классическая музыка', 'классическая', 'барокко', 'симфония', 'оркестр']
  },
  {
    canonical: 'opera',
    exactTags: ['opera'],
    queryAliases: ['опера']
  },
  {
    canonical: 'instrumental',
    exactTags: ['instrumental', 'instrumental music'],
    queryAliases: ['инструментал', 'инструментальная']
  },
  {
    canonical: 'piano',
    exactTags: ['piano', 'piano solo'],
    queryAliases: ['фортепиано', 'пианино']
  },
  {
    canonical: 'soundtrack',
    exactTags: ['soundtrack', 'soundtracks', 'film music', 'movie soundtracks', 'ost'],
    queryAliases: ['саундтреки', 'саундтрек', 'киномузыка', 'музыка из кино']
  },
  {
    canonical: 'jazz',
    exactTags: ['jazz', 'jazz music', 'smooth jazz', 'acid jazz', 'nu jazz', 'bebop', 'swing', 'big band', 'fusion'],
    queryAliases: ['джаз', 'свинг', 'бибоп', 'эйсид джаз', 'ню джаз', 'фьюжн']
  },
  {
    canonical: 'smoothJazz',
    exactTags: ['smooth jazz', 'smoothjazz'],
    queryAliases: ['смуз джаз', 'смуф джаз']
  },
  {
    canonical: 'blues',
    exactTags: ['blues'],
    queryAliases: ['блюз']
  },
  {
    canonical: 'soul',
    exactTags: ['soul', 'northern soul', 'neo soul'],
    queryAliases: ['соул', 'нео соул']
  },
  {
    canonical: 'funk',
    exactTags: ['funk', 'groove'],
    queryAliases: ['фанк', 'грув']
  },
  {
    canonical: 'groove',
    exactTags: ['groove', 'funk', 'soul', 'disco'],
    queryAliases: ['фанк и соул']
  },
  {
    canonical: 'disco',
    exactTags: ['disco', 'italo disco'],
    queryAliases: ['диско', 'итало диско']
  },
  {
    canonical: 'rnb',
    exactTags: ['rnb', 'r&b', 'r n b', 'r b', 'rhythm and blues', 'rhythm & blues'],
    queryAliases: ['ар эн би', 'ритм энд блюз', 'ритм н блюз', 'рнб']
  },
  {
    canonical: 'electronic',
    exactTags: ['electronic', 'electronica', 'electronic music', 'electro', 'idm'],
    queryAliases: ['электроника', 'электронная музыка', 'электро']
  },
  {
    canonical: 'house',
    exactTags: ['house', 'house music', 'progressive house', 'vocal house'],
    queryAliases: ['хаус', 'прогрессив хаус', 'вокал хаус']
  },
  {
    canonical: 'deepHouse',
    exactTags: ['deep house', 'deephouse'],
    queryAliases: ['дип хаус', 'дипхаус']
  },
  {
    canonical: 'techHouse',
    exactTags: ['tech house', 'techhouse'],
    queryAliases: ['тек хаус', 'текхаус']
  },
  {
    canonical: 'techno',
    exactTags: ['techno', 'minimal techno', 'minimal'],
    queryAliases: ['техно', 'минимал техно', 'минимал']
  },
  {
    canonical: 'trance',
    exactTags: ['trance', 'trance music', 'progressive trance', 'psytrance'],
    queryAliases: ['транс', 'псай транс', 'псайтранс', 'прогрессив транс']
  },
  {
    canonical: 'dubstep',
    exactTags: ['dubstep'],
    queryAliases: ['дабстеп']
  },
  {
    canonical: 'edm',
    exactTags: ['edm', 'electronic dance music', 'rave'],
    queryAliases: ['едм', 'рейв', 'танцевальная электроника']
  },
  {
    canonical: 'synthwave',
    exactTags: ['synthwave', 'retrowave', 'synthpop', 'vaporwave'],
    queryAliases: ['синтвейв', 'ретровейв', 'синти поп', 'вейпорвейв']
  },
  {
    canonical: 'ambient',
    exactTags: ['ambient', 'ambient music', 'drone', 'space music'],
    queryAliases: ['эмбиент', 'амбиент', 'дрон']
  },
  {
    canonical: 'chillout',
    exactTags: ['chillout', 'chill', 'chill out', 'chillhop'],
    queryAliases: ['чиллаут', 'чилаут', 'чилл', 'чил', 'спокойное', 'спокойная музыка']
  },
  {
    canonical: 'downtempo',
    exactTags: ['downtempo', 'trip hop', 'triphop'],
    queryAliases: ['даунтемпо', 'трип хоп']
  },
  {
    canonical: 'lounge',
    exactTags: ['lounge', 'bar lounge'],
    queryAliases: ['лаунж', 'лаундж']
  },
  {
    canonical: 'lofi',
    exactTags: ['lofi', 'lo fi', 'lo fi hip hop', 'lofi hip hop'],
    queryAliases: ['лоу фай', 'лоуфай', 'лофай']
  },
  {
    canonical: 'newAge',
    exactTags: ['new age', 'newage'],
    queryAliases: ['нью эйдж', 'ньюэйдж']
  },
  {
    canonical: 'meditation',
    exactTags: ['meditation', 'relax', 'relaxation', 'sleep', 'nature sounds', 'yoga'],
    queryAliases: ['медитация', 'релакс', 'для сна', 'звуки природы']
  },
  {
    canonical: 'reggae',
    exactTags: ['reggae', 'roots'],
    queryAliases: ['регги', 'рэгги']
  },
  {
    canonical: 'ska',
    exactTags: ['ska'],
    queryAliases: ['ска']
  },
  {
    canonical: 'dub',
    exactTags: ['dub'],
    queryAliases: ['даб']
  },
  {
    canonical: 'dancehall',
    exactTags: ['dancehall'],
    queryAliases: ['дэнсхолл', 'дансхолл']
  },
  {
    canonical: 'dance',
    exactTags: ['dance', 'dance music', 'dance hits', 'club', 'club music', 'club dance'],
    queryAliases: ['танцевальная', 'танцевальная музыка', 'клубная', 'дэнс']
  },
  {
    canonical: 'eurodance',
    exactTags: ['eurodance', 'italodance'],
    queryAliases: ['евродэнс', 'евроденс']
  },
  {
    canonical: 'hits',
    exactTags: ['hits', 'top 40', 'top40', 'greatest hits', 'hit music', 'charts', 'chart'],
    queryAliases: ['хиты', 'топ 40', 'чарты']
  },
  {
    canonical: 'oldies',
    exactTags: ['oldies', 'retro', 'classic hits', 'golden oldies', 'nostalgia'],
    queryAliases: ['ретро', 'золотые хиты', 'олдис']
  },
  {
    canonical: 'sixties',
    exactTags: ['60s', '1960s', '60er', 'sixties'],
    queryAliases: ['60 е', '60е', 'шестидесятые']
  },
  {
    canonical: 'seventies',
    exactTags: ['70s', '1970s', '70er', 'seventies'],
    queryAliases: ['70 е', '70е', 'семидесятые']
  },
  {
    canonical: 'eighties',
    exactTags: ['80s', '1980s', '80er', 'eighties'],
    queryAliases: ['80 е', '80е', 'восьмидесятые']
  },
  {
    canonical: 'nineties',
    exactTags: ['90s', '1990s', '90er', 'nineties'],
    queryAliases: ['90 е', '90е', 'девяностые']
  },
  {
    canonical: 'twoThousands',
    exactTags: ['00s', '2000s', '2000er'],
    queryAliases: ['2000 е', '2000е', 'нулевые', 'двухтысячные']
  },
  {
    canonical: 'country',
    exactTags: ['country', 'country music', 'americana'],
    queryAliases: ['кантри', 'американа']
  },
  {
    canonical: 'folk',
    exactTags: ['folk', 'folk music', 'traditional', 'celtic', 'bluegrass', 'acoustic', 'volksmusik'],
    queryAliases: ['фолк', 'народная', 'акустика', 'кельтская', 'блюграсс', 'фолк и традиции']
  },
  {
    canonical: 'world',
    exactTags: ['world', 'world music', 'international', 'ethnic', 'traditional'],
    queryAliases: ['музыка мира', 'мировая музыка', 'этно', 'этническая']
  },
  {
    canonical: 'latin',
    exactTags: ['latin', 'latin music', 'latino', 'musica latina'],
    queryAliases: ['латино', 'латинская', 'латинская музыка']
  },
  {
    canonical: 'salsa',
    exactTags: ['salsa', 'merengue'],
    queryAliases: ['сальса']
  },
  {
    canonical: 'samba',
    exactTags: ['samba'],
    queryAliases: ['самба']
  },
  {
    canonical: 'cumbia',
    exactTags: ['cumbia', 'banda', 'ranchera', 'mariachi'],
    queryAliases: ['кумбия', 'марьячи']
  },
  {
    canonical: 'bachata',
    exactTags: ['bachata'],
    queryAliases: ['бачата']
  },
  {
    canonical: 'reggaeton',
    exactTags: ['reggaeton'],
    queryAliases: ['реггетон']
  },
  {
    canonical: 'chanson',
    exactTags: ['chanson', 'shanson', 'шансон'],
    queryAliases: ['шансон', 'русский шансон', 'французский шансон']
  },
  {
    canonical: 'kpop',
    exactTags: ['kpop', 'k pop', 'korean'],
    queryAliases: ['кей поп', 'к поп', 'корейская']
  },
  {
    canonical: 'jpop',
    exactTags: ['jpop', 'j pop', 'citypop', 'city pop'],
    queryAliases: ['джей поп', 'ж поп', 'японский поп', 'сити поп']
  },
  {
    canonical: 'citypop',
    exactTags: ['citypop', 'city pop'],
    queryAliases: ['сити поп', 'ситипоп']
  },
  {
    canonical: 'anime',
    exactTags: ['anime'],
    queryAliases: ['аниме']
  },
  {
    canonical: 'chiptune',
    exactTags: ['chiptune', '8 bit', '8bit', 'video game music', 'game music', 'gaming'],
    queryAliases: ['чиптюн', 'игровая музыка', '8 бит']
  },
  {
    canonical: 'afrobeat',
    exactTags: ['afrobeat', 'afrobeats', 'african', 'african music'],
    queryAliases: ['афробит', 'африканская']
  },
  {
    canonical: 'bollywood',
    exactTags: ['bollywood', 'hindi', 'desi', 'punjabi'],
    queryAliases: ['болливуд', 'индийская']
  },
  {
    canonical: 'industrial',
    exactTags: ['industrial'],
    queryAliases: ['индастриал']
  },
  {
    canonical: 'news',
    exactTags: ['news', 'news talk', 'news radio', 'local news', 'information'],
    queryAliases: ['новости', 'новостное']
  },
  {
    canonical: 'talk',
    exactTags: ['talk', 'talk radio', 'speech', 'talk speech'],
    queryAliases: ['разговорное', 'ток шоу', 'слово']
  },
  {
    canonical: 'sports',
    exactTags: ['sports', 'sport', 'sports talk', 'football'],
    queryAliases: ['спорт', 'спортивное', 'футбол']
  },
  {
    canonical: 'culture',
    exactTags: ['culture', 'cultura'],
    queryAliases: ['культура']
  },
  {
    canonical: 'comedy',
    exactTags: ['comedy', 'humor'],
    queryAliases: ['комедия', 'юмор']
  },
  {
    canonical: 'children',
    exactTags: ['children', 'kids'],
    queryAliases: ['детское', 'для детей']
  },
  {
    canonical: 'christmas',
    exactTags: ['christmas', 'christmas music', 'xmas', 'holiday'],
    queryAliases: ['праздничная', 'новогодняя', 'рождественская']
  }
];

const LOOKUP_TO_GROUP = new Map<string, GenreAliasGroup>();
for (const group of GENRE_ALIAS_GROUPS) {
  for (const raw of [...group.exactTags, ...group.queryAliases]) {
    const key = normalizeGenreLookup(raw);
    if (key && !LOOKUP_TO_GROUP.has(key)) {
      LOOKUP_TO_GROUP.set(key, group);
    }
  }
}

export const resolveQueryGenreAliases = (
  query: string
): { canonical: string; exactTags: readonly string[]; relatedTags: readonly string[] } | null => {
  const key = normalizeGenreLookup(query);
  if (!key) return null;
  const hit = LOOKUP_TO_GROUP.get(key);
  if (!hit) return null;
  return {
    canonical: hit.canonical,
    exactTags: hit.exactTags,
    relatedTags: hit.relatedTags ?? []
  };
};

export const expandTagFilterTerms = (tag: string): string[] => {
  const key = normalizeGenreLookup(tag);
  if (!key) return [];
  const hit = LOOKUP_TO_GROUP.get(key);
  if (!hit) return [key];
  return Array.from(new Set(hit.exactTags.map(normalizeGenreLookup).filter(Boolean)));
};

const tagMatchesTerm = (normalizedTag: string, normalizedTerm: string): boolean => {
  if (!normalizedTag || !normalizedTerm) return false;
  if (normalizedTag === normalizedTerm) return true;
  // Whole-word token match avoids false hits like "soul" in "seoul"
  const tagWords = normalizedTag.split(' ');
  const termWords = normalizedTerm.split(' ');
  if (termWords.length === 1) {
    return tagWords.includes(normalizedTerm);
  }
  return ` ${normalizedTag} `.includes(` ${normalizedTerm} `);
};

export const stationMatchesAnyTag = (
  stationTags: readonly string[],
  targetTags: readonly string[]
): boolean => {
  if (!stationTags.length || !targetTags.length) return false;
  const normalizedTargets = targetTags.map(collapseTagForMatch).filter(Boolean);
  for (const raw of stationTags) {
    const normTag = collapseTagForMatch(raw);
    if (!normTag) continue;
    for (const target of normalizedTargets) {
      if (tagMatchesTerm(normTag, target)) return true;
    }
  }
  return false;
};

export const scoreStationGenreMatch = (
  stationTags: readonly string[],
  targetTags: readonly string[],
  relatedTags: readonly string[] = []
): number => {
  if (!stationTags.length) return 0;
  const normalizedTargets = targetTags.map(collapseTagForMatch).filter(Boolean);
  const normalizedRelated = relatedTags.map(collapseTagForMatch).filter(Boolean);

  let bestExact = 0;
  let bestExactIndex = -1;
  let bestRelated = 0;

  for (let i = 0; i < stationTags.length; i += 1) {
    const normTag = collapseTagForMatch(stationTags[i]!);
    if (!normTag) continue;

    for (const target of normalizedTargets) {
      let tier = 0;
      if (normTag === target) {
        tier = i === 0 ? 12 : i <= 2 ? 8 : 4;
      } else if (tagMatchesTerm(normTag, target)) {
        tier = i === 0 ? 5 : 3;
      }
      if (tier > bestExact) {
        bestExact = tier;
        bestExactIndex = i;
      }
    }

    if (bestExact === 0 && normalizedRelated.length) {
      for (const rel of normalizedRelated) {
        if (tagMatchesTerm(normTag, rel)) {
          bestRelated = Math.max(bestRelated, 2);
        }
      }
    }
  }

  if (bestExact > 0) {
    let score = bestExact;
    // Reward focused/specialized stations and gently penalize broad grab-bags
    // unless the target genre is genuinely their primary (index 0) tag.
    if (stationTags.length <= 3) score += 4;
    else if (stationTags.length >= 6 && bestExactIndex > 0) score -= 2;
    return score;
  }

  return bestRelated;
};
