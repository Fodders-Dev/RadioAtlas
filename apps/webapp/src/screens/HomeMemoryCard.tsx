import type { HomeMemory } from '../lib/homeMemory';
import { useLocale } from '../state/LocaleContext';
import './home-memory-card.css';

const pluralCategory = (count: number, locale: string): 'one' | 'few' | 'many' | 'other' => {
  try {
    const form = new Intl.PluralRules(locale).select(count);
    if (form === 'one' || form === 'few' || form === 'many') return form;
    return 'other';
  } catch {
    return 'other';
  }
};

type PostcardPalette = {
  id: 'coast' | 'ridge' | 'midnight' | 'horizon';
  skyTop: string;
  skyBottom: string;
  sun: string;
  far: string;
  mid: string;
  near: string;
  accent: string;
  ink: string;
  light: boolean;
};

const PALETTES: ReadonlyArray<PostcardPalette> = [
  {
    id: 'coast',
    skyTop: '#dfd0ad',
    skyBottom: '#f4e4c1',
    sun: '#c95637',
    far: '#5e7e7a',
    mid: '#2d5258',
    near: '#1e3942',
    accent: '#fff5e0',
    ink: '#2d2620',
    light: true
  },
  {
    id: 'ridge',
    skyTop: '#d7a994',
    skyBottom: '#f2d8c2',
    sun: '#df913b',
    far: '#9d5947',
    mid: '#5f3b3a',
    near: '#2f262a',
    accent: '#fff1e0',
    ink: '#312320',
    light: true
  },
  {
    id: 'midnight',
    skyTop: '#101f36',
    skyBottom: '#243c5e',
    sun: '#ebaa4c',
    far: '#1d3452',
    mid: '#162741',
    near: '#0d192c',
    accent: '#ffe6b8',
    ink: '#f6ebd6',
    light: false
  },
  {
    id: 'horizon',
    skyTop: '#b7c7b0',
    skyBottom: '#ede6c6',
    sun: '#d1783c',
    far: '#68826b',
    mid: '#3b5748',
    near: '#24352c',
    accent: '#fff7e6',
    ink: '#253129',
    light: true
  }
];

const PostcardArt = ({
  memory,
  dateDay,
  dateMonth
}: {
  memory: HomeMemory;
  dateDay: string;
  dateMonth: string;
}) => {
  const palette = PALETTES[memory.seed % PALETTES.length] ?? PALETTES[0]!;
  const gradId = `mem-sky-${palette.id}-${memory.seed % 997}`;

  return (
    <div
      className="home-memory-art"
      data-memory-scene={palette.id}
      style={{
        ['--mem-ink' as string]: palette.ink,
        ['--mem-accent' as string]: palette.accent
      }}
      aria-hidden="true"
    >
      <svg className="home-memory-scene" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette.skyTop} />
            <stop offset="100%" stopColor={palette.skyBottom} />
          </linearGradient>
        </defs>
        <rect width="400" height="260" fill={`url(#${gradId})`} />

        {/* Risograph diagonal print bands */}
        <g fill={palette.accent} opacity={palette.light ? '0.2' : '0.07'}>
          <polygon points="0,0 130,0 45,260 0,260" />
          <polygon points="210,0 245,0 165,260 130,260" />
        </g>

        {/* Broadcast signal arcs */}
        <g fill="none" stroke={palette.accent} strokeOpacity={palette.light ? '0.52' : '0.26'} strokeWidth="1.4">
          <circle cx="294" cy="88" r="46" />
          <circle cx="294" cy="88" r="70" strokeDasharray="4 6" />
          <circle cx="294" cy="88" r="98" strokeOpacity="0.2" />
        </g>

        {/* Bold screenprint sun / moon disc */}
        <circle cx="294" cy="88" r="30" fill={palette.sun} />
        <circle cx="298" cy="84" r="30" fill="none" stroke={palette.accent} strokeOpacity="0.35" strokeWidth="1" />

        {palette.id === 'midnight' ? (
          <>
            <g fill={palette.accent} opacity="0.72">
              <circle cx="58" cy="44" r="1.8" />
              <circle cx="116" cy="30" r="1.3" />
              <circle cx="174" cy="54" r="1.7" />
              <circle cx="220" cy="26" r="1.4" />
              <circle cx="352" cy="40" r="1.8" />
              <circle cx="88" cy="80" r="1.2" />
              <circle cx="144" cy="96" r="1.1" />
            </g>
            {/* Modernist skyline + tall broadcast mast */}
            <path
              d="M0 202h30v-44h28v22h18v-60h32v60h14v-34h26v48h20v-74h34v74h18v-40h28v40h20v-62h32v62h24v-36h34v36h40v58H0Z"
              fill={palette.far}
            />
            <g stroke={palette.accent} strokeWidth="1.8" fill="none" strokeLinecap="round">
              <path d="M185 120V66M178 86h14M181 102h8" opacity="0.8" />
              <circle cx="185" cy="63" r="2.6" fill={palette.sun} stroke="none" />
              <path d="M174 56a14 14 0 0 1 22 0" opacity="0.55" />
            </g>
            <path d="M0 210q100-18 200-4t200-6v60H0Z" fill={palette.near} />
            <g fill={palette.sun} opacity="0.9">
              <rect x="82" y="132" width="5" height="6" />
              <rect x="92" y="144" width="5" height="6" />
              <rect x="174" y="124" width="5" height="6" />
              <rect x="190" y="138" width="5" height="6" />
              <rect x="276" y="128" width="5" height="6" />
              <rect x="288" y="142" width="5" height="6" />
              <rect x="334" y="152" width="5" height="6" />
            </g>
            {/* Water reflections */}
            <g stroke={palette.sun} strokeWidth="2" opacity="0.34" strokeLinecap="round">
              <line x1="274" y1="224" x2="314" y2="224" />
              <line x1="282" y1="234" x2="306" y2="234" />
              <line x1="176" y1="228" x2="196" y2="228" />
            </g>
          </>
        ) : palette.id === 'coast' ? (
          <>
            {/* Headland & striped lighthouse travel-poster cut */}
            <path d="M0 154q68-36 146-12t140-8q58-20 114 4v122H0Z" fill={palette.far} />
            <path d="M0 184q96-30 198-4t202-10v90H0Z" fill={palette.mid} />
            {/* Lighthouse */}
            <g transform="translate(88 92)">
              <polygon points="0,78 16,78 12,18 4,18" fill={palette.accent} />
              <polygon points="3,40 13,40 14,52 2,52" fill={palette.sun} />
              <polygon points="4,18 12,18 13,26 3,26" fill={palette.sun} />
              <rect x="2" y="10" width="12" height="8" fill={palette.near} />
              <polygon points="0,10 16,10 8,2" fill={palette.sun} />
              <polygon points="14,13 130,-10 130,28" fill={palette.accent} opacity="0.22" />
            </g>
            {/* Sailboat silhouette */}
            <g transform="translate(262 152)" fill={palette.accent}>
              <polygon points="0,18 16,18 8,-8" />
              <polygon points="11,18 24,18 11,-2" opacity="0.72" />
              <path d="M-4 21h32l-4 7H2Z" fill={palette.near} />
            </g>
            <path d="M0 208q100-14 200 6t200-10v56H0Z" fill={palette.near} />
            <g fill="none" stroke={palette.accent} strokeWidth="2.2" strokeLinecap="round" strokeOpacity="0.65">
              <path d="M18 220q56-10 112 0t112 0 112 0" />
              <path d="M48 238q50-8 100 0t100 0 100 0" strokeOpacity="0.4" />
            </g>
          </>
        ) : palette.id === 'ridge' ? (
          <>
            {/* Mid-century alpine peaks with crisp sunlit/shadow facets */}
            <polygon points="0,186 78,94 156,186" fill={palette.far} />
            <polygon points="78,94 156,186 108,186" fill={palette.mid} opacity="0.55" />
            <polygon points="94,196 196,76 298,196" fill={palette.far} />
            <polygon points="196,76 298,196 228,196" fill={palette.mid} />
            <polygon points="196,76 174,104 196,98 214,108" fill={palette.accent} opacity="0.88" />
            <polygon points="246,192 332,108 416,192" fill={palette.mid} />
            <path d="M0 198q110-28 214-4t186-12v78H0Z" fill={palette.near} />
            {/* Grounded graphic pine silhouettes along ridge */}
            <g fill={palette.near}>
              <polygon points="34,196 46,162 58,196" />
              <polygon points="52,194 61,170 70,194" />
              <polygon points="328,196 341,158 354,196" />
              <polygon points="348,194 358,170 368,194" />
            </g>
            {/* Horizontal vintage litho hairlines */}
            <g stroke={palette.accent} strokeOpacity="0.2" strokeWidth="1">
              <line x1="0" y1="216" x2="400" y2="216" />
              <line x1="0" y1="232" x2="400" y2="232" />
            </g>
          </>
        ) : (
          <>
            {/* Layered plateau horizon + winding road + radio relay */}
            <path d="M0 140h92l26 22h112l24-18h146v116H0Z" fill={palette.far} />
            <path d="M0 176q92-26 196 4t204-16v96H0Z" fill={palette.mid} />
            <path d="M0 208q114-18 226 8t174-14v58H0Z" fill={palette.near} />
            {/* Winding graphic highway */}
            <path
              d="M150 260 Q185 210 228 196 T312 162"
              fill="none"
              stroke={palette.accent}
              strokeWidth="10"
              strokeOpacity="0.22"
            />
            <path
              d="M150 260 Q185 210 228 196 T312 162"
              fill="none"
              stroke={palette.accent}
              strokeWidth="2"
              strokeDasharray="6 6"
              strokeOpacity="0.72"
            />
            {/* Minimalist ridge relay tower */}
            <g stroke={palette.accent} strokeWidth="1.6" fill="none" opacity="0.78">
              <path d="M126 162V124M121 142h10" />
              <circle cx="126" cy="122" r="2.2" fill={palette.sun} stroke="none" />
              <path d="M118 116a10 10 0 0 1 16 0" />
            </g>
          </>
        )}

        {/* Double fine print-border frame */}
        <rect x="9" y="9" width="382" height="242" rx="9" fill="none" stroke={palette.accent} strokeOpacity="0.46" strokeWidth="1.2" />
        <rect x="14" y="14" width="372" height="232" rx="6" fill="none" stroke={palette.accent} strokeOpacity="0.2" strokeWidth="0.8" />
      </svg>

      <span className="home-memory-airmail">
        {memory.flagEmoji ? <span className="home-memory-flag">{memory.flagEmoji}</span> : null}
        <span>RADIO ATLAS · {memory.countryCode || 'AIR'}</span>
      </span>

      {dateDay && dateMonth ? (
        <div className="home-memory-stamp" data-memory-stamp>
          <span className="home-memory-stamp-day">{dateDay}</span>
          <span className="home-memory-stamp-month">{dateMonth}</span>
        </div>
      ) : null}
    </div>
  );
};

type Props = {
  memory: HomeMemory;
  isPlaying: boolean;
  busy: boolean;
  error: boolean;
  trackServiceLabel?: string;
  onListen: () => void;
  onShowOnGlobe: () => void;
  onFindTrack?: () => void;
};

const PLAY_PATH = 'M8 5v14l11-7Z';
const PAUSE_PATH = 'M7 5h4v14H7zm6 0h4v14h-4z';
const PIN_PATH = 'M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z';
const EXTERNAL_PATH = 'M7 17 17 7M9 7h8v8';

export function HomeMemoryCard({
  memory,
  isPlaying,
  busy,
  error,
  trackServiceLabel,
  onListen,
  onShowOnGlobe,
  onFindTrack
}: Props) {
  const { t, locale } = useLocale();

  const ageLabel =
    memory.ageKind === 'days' && memory.daysAgo !== null
      ? t(`journal.memoryDaysAgo.${pluralCategory(memory.daysAgo, locale)}`, {
          count: memory.daysAgo.toLocaleString(locale)
        })
      : memory.ageKind === 'yesterday'
        ? t('journal.memoryYesterday')
        : memory.ageKind === 'today'
          ? t('journal.memoryToday')
          : '';

  const placeText = memory.placeLabel
    ? [memory.placeLabel, ageLabel].filter(Boolean).join(', ')
    : [memory.find.stationName, ageLabel].filter(Boolean).join(', ');

  const stampDate = new Date(memory.find.timestamp);
  const validStamp =
    Number.isFinite(memory.find.timestamp) &&
    memory.find.timestamp > 0 &&
    Number.isFinite(stampDate.getTime());
  const dateDay = validStamp ? String(stampDate.getDate()).padStart(2, '0') : '';
  const dateMonth = validStamp
    ? stampDate
        .toLocaleDateString(locale, { month: 'short' })
        .replace(/\.$/, '')
        .toUpperCase()
        .slice(0, 4)
    : '';

  const countText =
    memory.stationFindCount >= 2
      ? t(`journal.memoryStationFinds.${pluralCategory(memory.stationFindCount, locale)}`, {
          count: memory.stationFindCount.toLocaleString(locale)
        })
      : '';

  const globeAriaLabel = t('journal.memoryOnGlobeAria', {
    place: memory.placeLabel || memory.find.stationName
  });

  const actionLabel = busy
    ? t('journal.memoryActionLoading')
    : isPlaying
      ? t('journal.memoryActionLive')
      : t('journal.memoryAction');

  return (
    <section
      className="calm-section home-memory-card"
      data-home-memory
      data-memory-station={memory.find.stationId}
      data-memory-playing={isPlaying ? 'true' : undefined}
      aria-label={t('journal.memoryTitle')}
    >
      <PostcardArt memory={memory} dateDay={dateDay} dateMonth={dateMonth} />

      <div className="home-memory-content">
        <div className="home-memory-body">
          <p className="home-memory-kicker">
            <span className="home-memory-kicker-label">{t('journal.memoryTitle')}</span>
          </p>
          <h2 className="home-memory-headline">
            {memory.flagEmoji && memory.placeLabel ? (
              <span className="home-memory-flag">{memory.flagEmoji}</span>
            ) : null}
            <span>{placeText}</span>
          </h2>
          <p className="home-memory-track">
            <span>{t('journal.memoryCaughtPrefix')}</span>{' '}
            <em title={memory.find.track}>{memory.find.track}</em>
          </p>
          <p className="home-memory-meta">
            <strong>{memory.find.stationName}</strong>
            {countText ? <span> · {countText}</span> : null}
          </p>
          {error ? (
            <p className="home-memory-error" role="status">
              {t('journal.memoryUnavailable')}
            </p>
          ) : null}
        </div>

        <div className="home-memory-actions">
          <button
            type="button"
            className="home-memory-play"
            data-home-memory-play
            disabled={busy}
            aria-pressed={isPlaying}
            onClick={onListen}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d={isPlaying ? PAUSE_PATH : PLAY_PATH} />
            </svg>
            <span>{actionLabel}</span>
          </button>
          {onFindTrack ? (
            <button
              type="button"
              className="home-memory-secondary"
              data-home-memory-track
              aria-label={`${trackServiceLabel || t('journal.memoryFindTrack')}: ${memory.find.track}`}
              onClick={onFindTrack}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d={EXTERNAL_PATH} />
              </svg>
              <span>{trackServiceLabel || t('journal.memoryFindTrack')}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="home-memory-globe"
            data-home-memory-globe
            aria-label={globeAriaLabel}
            onClick={onShowOnGlobe}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d={PIN_PATH} />
              <circle cx="12" cy="10" r="2.2" />
            </svg>
            <span>{t('journal.memoryOnGlobe')}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
