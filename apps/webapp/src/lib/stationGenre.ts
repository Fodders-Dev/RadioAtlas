import type { Station, StationLite } from '../types';

/**
 * What kind of music is this, in one word a listener would recognise?
 *
 * Used when a station gives us no track title — about 40% of them never do
 * (measured over the 10230 stations the harvester has probed: 4129 have been
 * checked and never once emitted a title). The player's largest line then has
 * nothing to announce, and a genre is the next most useful truth about what you
 * are hearing.
 *
 * ⚠ Raw Radio Browser tags cannot be shown as-is. Measured across the whole
 * 61560-station catalogue: only 65.5% have any tag at all, and among those the
 * first tag is an emoji or pure symbols 813 times, one or two characters 170
 * times, a URL 7 times — plus a long tail of things that describe the business
 * rather than the music («full service», «iheart», «commercial», «discography»).
 * There are 4855 distinct first tags and even the top 400 cover only half the
 * catalogue, so a deny-list would never converge.
 *
 * So the CURATED MAP BELOW IS THE FILTER. A tag we do not recognise yields
 * nothing and the caller falls back to «Прямой эфир» — which is still true.
 * Nothing unrecognised is ever printed at a listener.
 *
 * Returns a slug; the caller translates it via `genre.<slug>` so the label is in
 * the listener's language rather than the broadcaster's.
 */

// Canonical slugs. Every one of these MUST have a `genre.<slug>` entry in both
// locale files — a slug without a translation would render as a raw key.
export const GENRE_SLUGS = [
  'pop', 'rock', 'classicRock', 'hardRock', 'metal', 'punk', 'alternative', 'indie',
  'classical', 'opera', 'instrumental', 'piano', 'soundtrack',
  'jazz', 'smoothJazz', 'bossaNova', 'blues', 'soul', 'funk', 'disco', 'rnb',
  'electronic', 'house', 'deepHouse', 'techHouse', 'techno', 'trance', 'drumAndBass', 'dubstep', 'edm', 'synthwave',
  'ambient', 'chillout', 'downtempo', 'lounge', 'lofi', 'newAge', 'meditation',
  'hipHop', 'rap', 'reggae', 'ska', 'dancehall',
  'dance', 'eurodance', 'hits', 'top40', 'charts', 'oldies', 'retro',
  'sixties', 'seventies', 'eighties', 'nineties', 'twoThousands',
  'country', 'folk', 'bluegrass', 'world', 'latin', 'salsa', 'cumbia', 'bachata', 'reggaeton',
  'chanson', 'shanson', 'schlager', 'kpop', 'jpop', 'citypop', 'anime', 'bollywood', 'arabic', 'african', 'balkan',
  'gospel', 'christian', 'religious', 'quran',
  'news', 'talk', 'sports', 'culture', 'comedy', 'education', 'audiobook', 'children',
  'easyListening', 'adultContemporary', 'christmas'
] as const;

export type GenreSlug = (typeof GENRE_SLUGS)[number];

// Raw tag → slug. Keys are matched after lowercasing and collapsing punctuation
// to single spaces, so «Hip-Hop», «hip hop» and «HIP  HOP» all land on one entry.
// Aliases are drawn from the real tag distribution, not invented: the catalogue
// really does carry «80s», «80's», «1980s» and «80er» as separate tags.
const TAG_TO_GENRE: Record<string, GenreSlug> = {
  pop: 'pop', 'pop music': 'pop', 'popmusic': 'pop', 'поп музыка': 'pop', 'поп': 'pop',
  rock: 'rock', 'rock music': 'rock', 'рок': 'rock',
  'classic rock': 'classicRock', 'classicrock': 'classicRock', 'album rock': 'classicRock',
  'hard rock': 'hardRock', 'hardrock': 'hardRock',
  metal: 'metal', 'heavy metal': 'metal', 'death metal': 'metal', 'black metal': 'metal',
  'symphonic metal': 'metal', 'nu metal': 'metal', 'metalcore': 'metal', 'метал': 'metal', 'металл': 'metal',
  punk: 'punk', 'punk rock': 'punk', 'pop punk': 'punk', 'панк': 'punk', 'пост панк': 'punk',
  alternative: 'alternative', 'alternative rock': 'alternative', 'alt rock': 'alternative',
  grunge: 'alternative', 'альтернатива': 'alternative',
  indie: 'indie', 'indie rock': 'indie', 'indie pop': 'indie', 'инди': 'indie',
  classical: 'classical', 'classical music': 'classical', 'classic': 'classical',
  baroque: 'classical', symphony: 'classical', orchestra: 'classical', orchestral: 'classical', 'классика': 'classical',
  opera: 'opera',
  instrumental: 'instrumental',
  piano: 'piano',
  soundtrack: 'soundtrack', soundtracks: 'soundtrack', 'film music': 'soundtrack',
  'movie soundtracks': 'soundtrack', 'саундтреки': 'soundtrack',
  jazz: 'jazz', 'jazz music': 'jazz', 'big band': 'jazz', bigband: 'jazz', swing: 'jazz', 'джаз': 'jazz',
  'smooth jazz': 'smoothJazz', smoothjazz: 'smoothJazz',
  'bossa nova': 'bossaNova', bossanova: 'bossaNova', bossa: 'bossaNova', 'босса нова': 'bossaNova', 'босанова': 'bossaNova',
  blues: 'blues', 'блюз': 'blues', 'rhythm and blues': 'rnb',
  soul: 'soul', 'northern soul': 'soul', 'соул': 'soul',
  funk: 'funk', 'фанк': 'funk',
  disco: 'disco', 'диско': 'disco',
  rnb: 'rnb', 'r n b': 'rnb', 'r b': 'rnb', 'rhythm blues': 'rnb', urban: 'rnb',
  electronic: 'electronic', electronica: 'electronic', 'electronic music': 'electronic',
  synthpop: 'electronic', idm: 'electronic', 'электроника': 'electronic',
  synthwave: 'synthwave', retrowave: 'synthwave', vaporwave: 'synthwave', 'синтвейв': 'synthwave',
  house: 'house', 'house music': 'house', 'progressive house': 'house', 'vocal house': 'house', 'хаус': 'house',
  'deep house': 'deepHouse', deephouse: 'deepHouse', 'дип хаус': 'deepHouse',
  'tech house': 'techHouse',
  techno: 'techno', 'minimal techno': 'techno', 'техно': 'techno',
  trance: 'trance', 'progressive trance': 'trance', psytrance: 'trance', 'транс': 'trance',
  'drum and bass': 'drumAndBass', 'drum n bass': 'drumAndBass', 'drum & bass': 'drumAndBass',
  dnb: 'drumAndBass', 'd b': 'drumAndBass', 'd&b': 'drumAndBass',
  'драм н бейс': 'drumAndBass', 'драм н бэйс': 'drumAndBass', 'днб': 'drumAndBass',
  'drum bass': 'drumAndBass', jungle: 'drumAndBass', liquid: 'drumAndBass',
  dubstep: 'dubstep', bass: 'dubstep', 'дабстеп': 'dubstep',
  edm: 'edm', 'electronic dance music': 'edm', rave: 'edm',
  ambient: 'ambient', 'ambient music': 'ambient', space: 'ambient', drone: 'ambient', 'эмбиент': 'ambient',
  chillout: 'chillout', chill: 'chillout', 'chill out': 'chillout', chillhop: 'chillout', 'чиллаут': 'chillout', 'чилл': 'chillout',
  downtempo: 'downtempo', 'trip hop': 'downtempo', triphop: 'downtempo',
  lounge: 'lounge', 'bar lounge': 'lounge', 'лаунж': 'lounge',
  'lo fi': 'lofi', lofi: 'lofi', 'lo fi hip hop': 'lofi', 'лоу фай': 'lofi', 'лоуфай': 'lofi',
  'new age': 'newAge', newage: 'newAge',
  meditation: 'meditation', relax: 'meditation', relaxation: 'meditation', sleep: 'meditation',
  'nature sounds': 'meditation', yoga: 'meditation',
  'hip hop': 'hipHop', hiphop: 'hipHop', 'hip hop rap': 'hipHop', 'old school hip hop': 'hipHop', 'хип хоп': 'hipHop',
  rap: 'rap', 'rap music': 'rap', 'рэп': 'rap',
  reggae: 'reggae', roots: 'reggae', dub: 'reggae', 'регги': 'reggae',
  ska: 'ska',
  dancehall: 'dancehall',
  dance: 'dance', 'dance music': 'dance', 'dance hits': 'dance', club: 'dance',
  'club dance': 'dance', clubhits: 'dance', 'club hits': 'dance',
  eurodance: 'eurodance', italodance: 'eurodance', 'italo disco': 'eurodance',
  hits: 'hits', 'greatest hits': 'hits', 'hit music': 'hits', 'todays hits': 'hits',
  'adult hits': 'hits', 'pop hits': 'hits',
  'top 40': 'top40', top40: 'top40', 'top 40 pop': 'top40',
  charts: 'charts', chart: 'charts',
  oldies: 'oldies', 'classic hits': 'oldies', 'golden oldies': 'oldies', nostalgia: 'oldies',
  retro: 'retro', 'ретро': 'retro',
  '60s': 'sixties', "60's": 'sixties', '1960s': 'sixties', '60er': 'sixties', sixties: 'sixties',
  '70s': 'seventies', "70's": 'seventies', '1970s': 'seventies', '70er': 'seventies', seventies: 'seventies',
  '80s': 'eighties', "80's": 'eighties', '1980s': 'eighties', '80er': 'eighties', eighties: 'eighties',
  '90s': 'nineties', "90's": 'nineties', '1990s': 'nineties', '90er': 'nineties', nineties: 'nineties',
  '00s': 'twoThousands', '2000s': 'twoThousands', "2000's": 'twoThousands', '2000er': 'twoThousands',
  country: 'country', 'country music': 'country', americana: 'country',
  folk: 'folk', 'folk music': 'folk', 'volksmusik': 'folk', 'народная': 'folk',
  bluegrass: 'bluegrass',
  world: 'world', 'world music': 'world', international: 'world', ethnic: 'world',
  latin: 'latin', 'latin music': 'latin', latino: 'latin', 'musica latina': 'latin',
  salsa: 'salsa', merengue: 'salsa',
  cumbia: 'cumbia', banda: 'cumbia', ranchera: 'cumbia', mariachi: 'cumbia', regional: 'cumbia',
  bachata: 'bachata',
  reggaeton: 'reggaeton',
  chanson: 'chanson',
  'шансон': 'shanson', shanson: 'shanson',
  schlager: 'schlager', 'volkstumliche musik': 'schlager',
  'k pop': 'kpop', kpop: 'kpop', korean: 'kpop',
  'j pop': 'jpop', jpop: 'jpop', 'city pop': 'citypop', citypop: 'citypop',
  anime: 'anime', 'video game music': 'anime', chiptune: 'anime', 'чиптюн': 'anime',
  bollywood: 'bollywood', hindi: 'bollywood', desi: 'bollywood', punjabi: 'bollywood',
  arabic: 'arabic', 'arabic music': 'arabic', tarab: 'arabic',
  african: 'african', 'african music': 'african', afrobeat: 'african', afrobeats: 'african',
  balkan: 'balkan', 'turbo folk': 'balkan', 'narodna': 'balkan',
  gospel: 'gospel', 'gospel music': 'gospel',
  christian: 'christian', 'christian music': 'christian', 'contemporary christian': 'christian',
  'praise worship': 'christian', worship: 'christian',
  religious: 'religious', catholic: 'religious', bible: 'religious', islam: 'religious',
  islamic: 'religious', 'religion': 'religious', spiritual: 'religious',
  quran: 'quran', koran: 'quran', 'holy quran': 'quran', 'quran radio': 'quran', nasheed: 'quran',
  news: 'news', 'news talk': 'news', 'local news': 'news', information: 'news',
  'news radio': 'news', 'новости': 'news',
  talk: 'talk', 'talk radio': 'talk', 'talk speech': 'talk', speech: 'talk', 'разговорное': 'talk',
  sports: 'sports', sport: 'sports', 'sports talk': 'sports', football: 'sports',
  culture: 'culture', cultura: 'culture', 'культура': 'culture',
  comedy: 'comedy', humor: 'comedy',
  education: 'education', educational: 'education', science: 'education',
  audiobook: 'audiobook', audiobooks: 'audiobook', 'аудиокниги': 'audiobook',
  children: 'children', kids: 'children', 'children s music': 'children', 'детское': 'children',
  'easy listening': 'easyListening', easylistening: 'easyListening', 'beautiful music': 'instrumental', soft: 'easyListening',
  'soft rock': 'easyListening', 'adult standards': 'easyListening',
  'adult contemporary': 'adultContemporary', ac: 'adultContemporary',
  'hot adult contemporary': 'adultContemporary', 'soft adult contemporary': 'adultContemporary',
  christmas: 'christmas', 'christmas music': 'christmas', xmas: 'christmas', holiday: 'christmas'
};

/** Lowercase, strip punctuation and diacritic-free compare — «Hip-Hop» → «hip hop». */
const normalizeTag = (tag: string): string =>
  tag
    .toLowerCase()
    .replace(/[^\p{L}\p{N}']+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * ⚠ Where the catalogue's tag is not merely useless but WRONG, and printing it
 * would be worse than printing nothing.
 *
 * Radio Browser tags Quran recitation stations «classical» — «إذاعة القرآن
 * الكريم», «#radio quran» and others all carry it. Labelling recitation of
 * scripture as a music genre is not a small inaccuracy, so the station's own
 * name overrides the tag here. Deliberately narrow: only cases where a music
 * label would misrepresent what is being broadcast.
 */
const NAME_OVERRIDES: Array<{ pattern: RegExp; slug: GenreSlug }> = [
  { pattern: /(?:^|\W)(?:qur['’]?an|quraan|koran|коран)(?:\W|$)|قرآن|قران/iu, slug: 'quran' }
];

/**
 * The first tag we recognise, or null. Scans ALL tags rather than only the
 * first: broadcasters often lead with a business word («commercial», «local
 * radio») and put the music second.
 */
export const stationGenreSlug = (station: Station | StationLite | null | undefined): GenreSlug | null => {
  const name = station?.name;
  if (typeof name === 'string' && name.trim()) {
    const override = NAME_OVERRIDES.find((entry) => entry.pattern.test(name));
    if (override) return override.slug;
  }
  const raw = station?.tags;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  for (const chunk of raw.split(',')) {
    const normalized = normalizeTag(chunk);
    if (!normalized) continue;
    const hit = TAG_TO_GENRE[normalized];
    if (hit) return hit;
    // A leading article or a trailing «music»/«radio» is decoration, not a
    // different genre — «the blues», «jazz radio» and «blues music» are all one.
    const stripped = normalized.replace(/^the /, '').replace(/ (music|radio|fm|station)$/, '');
    if (stripped !== normalized && TAG_TO_GENRE[stripped]) return TAG_TO_GENRE[stripped];
  }
  return null;
};

// The coarse families the calm Globe and Feed draw with (mirrors
// apps/api/src/catalog/genreFamily.ts), derived from the fine slug above so
// the client never re-reads raw tags.
export type GenreFamily = 'pop' | 'rock' | 'electronic' | 'jazz' | 'classical' | 'chill' | 'hiphop' | 'world' | 'talk';

const SLUG_FAMILY: Record<GenreSlug, GenreFamily> = {
  pop: 'pop', rock: 'rock', classicRock: 'rock', hardRock: 'rock', metal: 'rock', punk: 'rock', alternative: 'rock', indie: 'rock',
  classical: 'classical', opera: 'classical', instrumental: 'classical', piano: 'classical', soundtrack: 'classical',
  jazz: 'jazz', smoothJazz: 'jazz', bossaNova: 'world', blues: 'jazz', soul: 'jazz', funk: 'jazz', disco: 'jazz', rnb: 'jazz',
  electronic: 'electronic', house: 'electronic', deepHouse: 'electronic', techHouse: 'electronic', techno: 'electronic', trance: 'electronic', drumAndBass: 'electronic', dubstep: 'electronic', edm: 'electronic', synthwave: 'electronic',
  ambient: 'chill', chillout: 'chill', downtempo: 'chill', lounge: 'chill', lofi: 'chill', newAge: 'chill', meditation: 'chill',
  hipHop: 'hiphop', rap: 'hiphop', reggae: 'hiphop', ska: 'hiphop', dancehall: 'hiphop',
  dance: 'pop', eurodance: 'pop', hits: 'pop', top40: 'pop', charts: 'pop', oldies: 'pop', retro: 'pop',
  sixties: 'pop', seventies: 'pop', eighties: 'pop', nineties: 'pop', twoThousands: 'pop',
  country: 'world', folk: 'world', bluegrass: 'world', world: 'world', latin: 'world', salsa: 'world', cumbia: 'world', bachata: 'world', reggaeton: 'world',
  chanson: 'world', shanson: 'world', schlager: 'pop', kpop: 'pop', jpop: 'pop', citypop: 'pop', anime: 'pop', bollywood: 'pop', arabic: 'world', african: 'world', balkan: 'world',
  gospel: 'talk', christian: 'talk', religious: 'talk', quran: 'talk',
  news: 'talk', talk: 'talk', sports: 'talk', culture: 'talk', comedy: 'talk', education: 'talk', audiobook: 'talk', children: 'talk',
  easyListening: 'pop', adultContemporary: 'pop', christmas: 'pop'
};

export const genreFamilyOfSlug = (slug: GenreSlug | null): GenreFamily | null => (slug ? SLUG_FAMILY[slug] : null);

export const stationGenreFamily = (station: Station | StationLite | null | undefined): GenreFamily | null =>
  genreFamilyOfSlug(stationGenreSlug(station));

export type BrowseGenreCategory = 'main' | 'electronic' | 'hiphop' | 'jazzSoul' | 'calm' | 'world' | 'decades' | 'spoken';

export type BrowseGenreEntry = {
  id: GenreSlug;
  queryTag: string;
  category: BrowseGenreCategory;
  aliases: readonly string[];
};

export const BROWSE_GENRE_CATEGORIES: readonly BrowseGenreCategory[] = [
  'main',
  'electronic',
  'hiphop',
  'jazzSoul',
  'calm',
  'world',
  'decades',
  'spoken'
];

// Single curated catalog powering the 1-tap «All genres» picker and reverse
// search matching. Deliberately balanced across rock/metal/electronic/hip-hop/
// pop/decades/world/jazz/talk so no single genre leads by default.
export const BROWSE_GENRE_CATALOG: readonly BrowseGenreEntry[] = [
  { id: 'pop', queryTag: 'pop', category: 'main', aliases: ['поп', 'pop', 'попса'] },
  { id: 'rock', queryTag: 'rock', category: 'main', aliases: ['рок', 'rock'] },
  { id: 'classicRock', queryTag: 'classic rock', category: 'main', aliases: ['классический рок', 'classic rock'] },
  { id: 'hardRock', queryTag: 'hard rock', category: 'main', aliases: ['хард-рок', 'hard rock'] },
  { id: 'metal', queryTag: 'metal', category: 'main', aliases: ['метал', 'металл', 'metal', 'heavy metal'] },
  { id: 'punk', queryTag: 'punk', category: 'main', aliases: ['панк', 'punk', 'пост-панк', 'post punk'] },
  { id: 'alternative', queryTag: 'alternative', category: 'main', aliases: ['альтернатива', 'alternative', 'grunge', 'гранж'] },
  { id: 'indie', queryTag: 'indie', category: 'main', aliases: ['инди', 'indie', 'indie rock'] },
  { id: 'hits', queryTag: 'hits', category: 'main', aliases: ['хиты', 'hits', 'top 40', 'чарты'] },

  { id: 'electronic', queryTag: 'electronic', category: 'electronic', aliases: ['электроника', 'electronic', 'electro'] },
  { id: 'drumAndBass', queryTag: 'dnb', category: 'electronic', aliases: ['драм-н-бейс', 'драм-н-бэйс', 'днб', 'drum and bass', 'dnb', 'd&b', 'jungle'] },
  { id: 'techno', queryTag: 'techno', category: 'electronic', aliases: ['техно', 'techno', 'minimal'] },
  { id: 'house', queryTag: 'house', category: 'electronic', aliases: ['хаус', 'house'] },
  { id: 'deepHouse', queryTag: 'deep house', category: 'electronic', aliases: ['дип-хаус', 'deep house'] },
  { id: 'trance', queryTag: 'trance', category: 'electronic', aliases: ['транс', 'trance', 'psytrance'] },
  { id: 'dubstep', queryTag: 'dubstep', category: 'electronic', aliases: ['дабстеп', 'dubstep'] },
  { id: 'synthwave', queryTag: 'synthwave', category: 'electronic', aliases: ['синтвейв', 'synthwave', 'retrowave', 'synthpop'] },
  { id: 'edm', queryTag: 'edm', category: 'electronic', aliases: ['edm', 'rave', 'рейв', 'танцевальная электроника'] },
  { id: 'dance', queryTag: 'dance', category: 'electronic', aliases: ['танцевальная', 'dance', 'club'] },
  { id: 'eurodance', queryTag: 'eurodance', category: 'electronic', aliases: ['евродэнс', 'eurodance'] },

  { id: 'hipHop', queryTag: 'hip hop', category: 'hiphop', aliases: ['хип-хоп', 'hip hop', 'hip-hop', 'hiphop'] },
  { id: 'rap', queryTag: 'rap', category: 'hiphop', aliases: ['рэп', 'реп', 'rap', 'trap', 'трэп'] },
  { id: 'rnb', queryTag: 'rnb', category: 'hiphop', aliases: ['rnb', 'r&b', 'ар-эн-би', 'ритм-н-блюз'] },
  { id: 'reggae', queryTag: 'reggae', category: 'hiphop', aliases: ['регги', 'reggae', 'dub', 'даб'] },
  { id: 'ska', queryTag: 'ska', category: 'hiphop', aliases: ['ска', 'ska'] },

  { id: 'jazz', queryTag: 'jazz', category: 'jazzSoul', aliases: ['джаз', 'jazz', 'swing', 'bebop'] },
  { id: 'smoothJazz', queryTag: 'smooth jazz', category: 'jazzSoul', aliases: ['смуз-джаз', 'смус-джаз', 'smooth jazz'] },
  { id: 'blues', queryTag: 'blues', category: 'jazzSoul', aliases: ['блюз', 'blues'] },
  { id: 'soul', queryTag: 'soul', category: 'jazzSoul', aliases: ['соул', 'soul'] },
  { id: 'funk', queryTag: 'funk', category: 'jazzSoul', aliases: ['фанк', 'funk', 'groove', 'грув'] },
  { id: 'disco', queryTag: 'disco', category: 'jazzSoul', aliases: ['диско', 'disco'] },
  { id: 'bossaNova', queryTag: 'bossa nova', category: 'jazzSoul', aliases: ['босса-нова', 'босанова', 'bossa nova', 'bossanova'] },

  { id: 'ambient', queryTag: 'ambient', category: 'calm', aliases: ['эмбиент', 'ambient'] },
  { id: 'chillout', queryTag: 'chillout', category: 'calm', aliases: ['чиллаут', 'чилаут', 'чилл', 'chillout', 'chill'] },
  { id: 'lofi', queryTag: 'lofi', category: 'calm', aliases: ['лоу-фай', 'лоуфай', 'lofi', 'lo-fi'] },
  { id: 'lounge', queryTag: 'lounge', category: 'calm', aliases: ['лаунж', 'лаундж', 'lounge'] },
  { id: 'downtempo', queryTag: 'downtempo', category: 'calm', aliases: ['даунтемпо', 'downtempo', 'trip hop'] },
  { id: 'classical', queryTag: 'classical', category: 'calm', aliases: ['классика', 'classical', 'baroque', 'symphony'] },
  { id: 'piano', queryTag: 'piano', category: 'calm', aliases: ['фортепиано', 'piano'] },
  { id: 'instrumental', queryTag: 'instrumental', category: 'calm', aliases: ['инструментал', 'instrumental'] },
  { id: 'soundtrack', queryTag: 'soundtrack', category: 'calm', aliases: ['саундтреки', 'soundtrack', 'ost', 'киномузыка'] },

  { id: 'folk', queryTag: 'folk', category: 'world', aliases: ['фолк', 'folk', 'народная', 'celtic'] },
  { id: 'country', queryTag: 'country', category: 'world', aliases: ['кантри', 'country'] },
  { id: 'world', queryTag: 'world', category: 'world', aliases: ['музыка мира', 'мировая музыка', 'world', 'world music'] },
  { id: 'latin', queryTag: 'latin', category: 'world', aliases: ['латино', 'латина', 'latin'] },
  { id: 'salsa', queryTag: 'salsa', category: 'world', aliases: ['сальса', 'salsa'] },
  { id: 'chanson', queryTag: 'chanson', category: 'world', aliases: ['шансон', 'chanson', 'shanson'] },
  { id: 'jpop', queryTag: 'jpop', category: 'world', aliases: ['j-pop', 'jpop', 'джей-поп', 'японский поп'] },
  { id: 'citypop', queryTag: 'citypop', category: 'world', aliases: ['сити-поп', 'city pop', 'citypop'] },
  { id: 'kpop', queryTag: 'kpop', category: 'world', aliases: ['k-pop', 'kpop', 'кей-поп'] },
  { id: 'anime', queryTag: 'anime', category: 'world', aliases: ['аниме', 'anime', 'chiptune', 'чиптюн', 'игровая музыка'] },

  { id: 'sixties', queryTag: '60s', category: 'decades', aliases: ['60-е', '60s', 'шестидесятые'] },
  { id: 'seventies', queryTag: '70s', category: 'decades', aliases: ['70-е', '70s', 'семидесятые'] },
  { id: 'eighties', queryTag: '80s', category: 'decades', aliases: ['80-е', '80s', 'восьмидесятые'] },
  { id: 'nineties', queryTag: '90s', category: 'decades', aliases: ['90-е', '90s', 'девяностые'] },
  { id: 'twoThousands', queryTag: '2000s', category: 'decades', aliases: ['2000-е', '00s', '2000s', 'нулевые', 'двухтысячные'] },
  { id: 'oldies', queryTag: 'oldies', category: 'decades', aliases: ['ретро', 'oldies', 'retro', 'золотые хиты'] },

  { id: 'news', queryTag: 'news', category: 'spoken', aliases: ['новости', 'news'] },
  { id: 'talk', queryTag: 'talk', category: 'spoken', aliases: ['разговорное', 'talk'] },
  { id: 'sports', queryTag: 'sports', category: 'spoken', aliases: ['спорт', 'sports'] },
  { id: 'culture', queryTag: 'culture', category: 'spoken', aliases: ['культура', 'culture'] },
  { id: 'comedy', queryTag: 'comedy', category: 'spoken', aliases: ['юмор', 'комедия', 'comedy'] },
  { id: 'children', queryTag: 'children', category: 'spoken', aliases: ['детское', 'children', 'kids'] }
];

export const normalizeSearchGenre = (value: string): string =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}&+]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const isBrowseGenreTag = (tag: string): boolean => {
  const norm = normalizeSearchGenre(tag);
  return BROWSE_GENRE_CATALOG.some(
    (entry) => normalizeSearchGenre(entry.queryTag) === norm
  );
};

export const matchTagTerm = (normalizedTag: string, normalizedTerm: string): boolean => {
  if (!normalizedTag || !normalizedTerm) return false;
  if (normalizedTag === normalizedTerm) return true;
  const termWords = normalizedTerm.split(' ');
  if (termWords.length === 1) {
    return normalizedTag.split(' ').includes(normalizedTerm);
  }
  return ` ${normalizedTag} `.includes(` ${normalizedTerm} `);
};

const normalizeStationNameKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Rank stations strictly by how strongly they match acceptedTags:
// specialized stations with primary-tag matches beat broad multi-genre hubs
// like BBC Radio 6 Music, mirrors are deduplicated, and excludeIds are pushed
// behind fresh picks so neighboring collections open with distinct #1 stations.
export const rankStationsForTags = <T extends StationLite>(
  stations: readonly T[],
  acceptedTags: readonly string[],
  options?: { excludeIds?: ReadonlySet<string>; exactOnly?: boolean }
): T[] => {
  const targets = acceptedTags.map(normalizeSearchGenre).filter(Boolean);
  if (!targets.length) return [];
  const scored: Array<{ station: T; score: number; excluded: boolean; idx: number }> = [];

  for (let idx = 0; idx < stations.length; idx += 1) {
    const station = stations[idx]!;
    const rawTags = (station.tags || '')
      .split(',')
      .map(normalizeSearchGenre)
      .filter(Boolean);
    if (!rawTags.length) continue;

    let bestTier = 0;
    let bestIndex = -1;
    for (let i = 0; i < rawTags.length; i += 1) {
      const stTag = rawTags[i]!;
      for (const target of targets) {
        let tier = 0;
        if (stTag === target) {
          tier = i === 0 ? 100 : i <= 2 ? 60 : 25;
        } else if (!options?.exactOnly && matchTagTerm(stTag, target)) {
          tier = i === 0 ? 50 : 25;
        }
        if (tier > bestTier) {
          bestTier = tier;
          bestIndex = i;
        }
      }
    }
    if (bestTier === 0) continue;

    let score = bestTier;
    if (rawTags.length <= 3) score += 30;
    else if (rawTags.length >= 6 && bestIndex > 0) score -= 20;
    if (station.lastcheckok === 1) score += 10;
    else if (station.lastcheckok === 0) score -= 50;
    if ((station.bitrate || 0) >= 128) score += 5;
    if ((station.url_resolved || station.url || '').startsWith('https://')) score += 5;
    if (station.country?.trim()) score += 3;

    const excluded = Boolean(options?.excludeIds?.has(station.stationuuid));
    scored.push({ station, score, excluded, idx });
  }

  scored.sort((a, b) =>
    Number(a.excluded) - Number(b.excluded) ||
    b.score - a.score ||
    a.idx - b.idx
  );

  const seenNames = new Set<string>();
  const out: T[] = [];
  for (const entry of scored) {
    const nameKey = normalizeStationNameKey(entry.station.name || '');
    if (nameKey && seenNames.has(nameKey)) continue;
    if (nameKey) seenNames.add(nameKey);
    out.push(entry.station);
  }
  return out;
};
