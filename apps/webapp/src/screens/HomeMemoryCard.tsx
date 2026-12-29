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
    skyTop: '#d9c89f',
    skyBottom: '#f2dfb8',
    sun: '#e6b15a',
    far: '#91a192',
    mid: '#5f7668',
    near: '#a75f48',
    accent: '#fff6e3',
    ink: '#3a332a',
    light: true
  },
  {
    id: 'ridge',
    skyTop: '#cfaea0',
    skyBottom: '#ecd2be',
    sun: '#f0b86e',
    far: '#9b7b72',
    mid: '#6a5b59',
    near: '#8f4f3c',
    accent: '#fff3e6',
    ink: '#3b2e29',
    light: true
  },
  {
    id: 'midnight',
    skyTop: '#162442',
    skyBottom: '#2d3f63',
    sun: '#f2be6b',
    far: '#223557',
    mid: '#192a48',
    near: '#111d34',
    accent: '#ffe8bd',
    ink: '#f6ebd6',
    light: false
  },
  {
    id: 'horizon',
    skyTop: '#b9c4a6',
    skyBottom: '#e7e1be',
    sun: '#dfb055',
    far: '#8f997a',
    mid: '#606d54',
    near: '#9a6042',
    accent: '#fff8e8',
    ink: '#2d3328',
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

        {/* Subtle vinyl / radio signal rings */}
        <g fill="none" stroke={palette.accent} strokeOpacity={palette.light ? '0.38' : '0.22'} strokeWidth="1.2">
          <circle cx="292" cy="94" r="46" />
          <circle cx="292" cy="94" r="68" strokeDasharray="3 5" />
          <circle cx="292" cy="94" r="92" strokeOpacity="0.16" />
        </g>

        {/* Sun / Moon disc */}
        <circle cx="292" cy="94" r="28" fill={palette.sun} />
        <circle cx="292" cy="94" r="34" fill={palette.sun} opacity="0.24" />

        {palette.id === 'midnight' ? (
          <>
            <g fill={palette.accent} opacity="0.65">
              <circle cx="62" cy="48" r="1.4" />
              <circle cx="118" cy="34" r="1.1" />
              <circle cx="176" cy="58" r="1.5" />
              <circle cx="222" cy="28" r="1.2" />
              <circle cx="352" cy="44" r="1.4" />
              <circle cx="88" cy="86" r="1.0" />
            </g>
            {/* Skyline silhouette */}
            <path
              d="M0 198h28v-42h24v22h18v-54h30v54h16v-30h26v48h20v-68h34v68h18v-38h28v38h22v-58h32v58h24v-32h34v32h46v62H0Z"
              fill={palette.far}
            />
            <path d="M0 212q100-18 200-4t200-6v58H0Z" fill={palette.near} />
            <g fill="#ffcf73" opacity="0.82">
              <rect x="78" y="138" width="4" height="5" rx="1" />
              <rect x="88" y="146" width="4" height="5" rx="1" />
              <rect x="172" y="122" width="4" height="5" rx="1" />
              <rect x="182" y="134" width="4" height="5" rx="1" />
              <rect x="274" y="132" width="4" height="5" rx="1" />
              <rect x="284" y="142" width="4" height="5" rx="1" />
              <rect x="332" y="156" width="4" height="5" rx="1" />
            </g>
          </>
        ) : palette.id === 'coast' ? (
          <>
            <path d="M0 148q64-48 134-18t136-12q70-26 130 6v136H0Z" fill={palette.far} />
            <path d="M0 178q88-34 186-2t214-14v98H0Z" fill={palette.mid} />
            <path d="M0 206q96-14 198 6t202-12v60H0Z" fill={palette.near} />
            <g fill="none" stroke={palette.accent} strokeWidth="1.8" strokeOpacity="0.68">
              <path d="M18 220q56-10 112 0t112 0 112 0" />
              <path d="M48 236q50-8 100 0t100 0 100 0" strokeOpacity="0.45" />
            </g>
          </>
        ) : palette.id === 'ridge' ? (
          <>
            <path d="M0 156 58 106l54 44 64-58 66 56 58-42 52 38 48-24v140H0Z" fill={palette.far} />
            <path d="M0 186 72 136l68 46 78-44 68 42 58-28 56 36v72H0Z" fill={palette.mid} />
            <path d="M0 218q110-28 214-6t186-12v60H0Z" fill={palette.near} />
            <path d="M0 186 400 186M0 206 400 206M0 226 400 226" stroke={palette.accent} strokeOpacity="0.16" />
          </>
        ) : (
          <>
            <path d="M0 144q80-28 168-8t232-12v136H0Z" fill={palette.far} />
            <path d="M0 176q92-26 196 4t204-16v96H0Z" fill={palette.mid} />
            <path d="M0 206q114-20 226 8t174-14v60H0Z" fill={palette.near} />
            <path d="M0 176q120 12 240-10t160 6" fill="none" stroke={palette.accent} strokeOpacity="0.35" strokeWidth="1.4" />
          </>
        )}

        {/* Fine engraving frame */}
        <rect x="10" y="10" width="380" height="240" rx="10" fill="none" stroke={palette.accent} strokeOpacity="0.32" strokeWidth="1" />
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
