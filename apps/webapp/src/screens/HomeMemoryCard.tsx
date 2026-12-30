import { useEffect, useMemo, useState } from 'react';
import type { HomeMemory } from '../lib/homeMemory';
import {
  buildLocalChartData,
  formatCoordsLabel,
  loadWorldRings,
  peekWorldRings,
  type WorldRing
} from '../lib/worldMapGeometry';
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

const hasValidCoords = (lat?: number | null, lon?: number | null): boolean =>
  typeof lat === 'number' &&
  typeof lon === 'number' &&
  Number.isFinite(lat) &&
  Number.isFinite(lon) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lon) <= 180 &&
  !(Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001);

const PostcardMapPlate = ({
  memory,
  dateDay,
  dateMonth
}: {
  memory: HomeMemory;
  dateDay: string;
  dateMonth: string;
}) => {
  const [rings, setRings] = useState<WorldRing[] | null>(() => peekWorldRings());
  const [fallbackCoords, setFallbackCoords] = useState<{ lat: number; lon: number } | null>(null);

  const rawLat = memory.station?.geo_lat;
  const rawLon = memory.station?.geo_long;
  const stationHasCoords = hasValidCoords(rawLat, rawLon);

  useEffect(() => {
    let alive = true;
    if (!rings) {
      void loadWorldRings()
        .then((loaded) => {
          if (alive) setRings(loaded);
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [rings]);

  useEffect(() => {
    if (stationHasCoords) {
      setFallbackCoords(null);
      return;
    }
    const query = memory.station?.country || memory.countryLabel || memory.placeLabel;
    if (!query) return;
    let alive = true;
    void import('../lib/geoResolver')
      .then(({ resolveCountryCoords }) => {
        if (!alive) return;
        const resolved = resolveCountryCoords(query);
        if (resolved && hasValidCoords(resolved.lat, resolved.lon)) {
          setFallbackCoords({ lat: resolved.lat, lon: resolved.lon });
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [memory.countryLabel, memory.placeLabel, memory.station?.country, stationHasCoords]);

  const coords = stationHasCoords
    ? { lat: rawLat as number, lon: rawLon as number }
    : fallbackCoords;

  const chart = useMemo(() => {
    if (!rings || !coords) return null;
    // Tighter coastal framing for exact station locations, slightly wider for country centroids.
    const spanLon = stationHasCoords ? 32 : 52;
    return buildLocalChartData(rings, coords.lat, coords.lon, spanLon, 400, 220);
  }, [coords, rings, stationHasCoords]);

  const coordsCaption = coords ? formatCoordsLabel(coords.lat, coords.lon) : '';

  return (
    <div className="home-memory-art" data-memory-scene="atlas" aria-hidden="true">
      <svg
        className="home-memory-scene"
        viewBox="0 0 400 220"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect width="400" height="220" fill="var(--mem-sea)" />

        {/* Subtle compass degree grid */}
        {chart ? (
          <g className="home-memory-grid">
            {chart.graticulePaths.map((d, idx) => (
              <path key={idx} d={d} />
            ))}
          </g>
        ) : (
          <g className="home-memory-grid">
            <line x1="80" y1="0" x2="80" y2="220" />
            <line x1="160" y1="0" x2="160" y2="220" />
            <line x1="240" y1="0" x2="240" y2="220" />
            <line x1="320" y1="0" x2="320" y2="220" />
            <line x1="0" y1="55" x2="400" y2="55" />
            <line x1="0" y1="110" x2="400" y2="110" />
            <line x1="0" y1="165" x2="400" y2="165" />
          </g>
        )}

        {/* Real Natural Earth coastlines */}
        {chart?.landPath ? (
          <path className="home-memory-land" d={chart.landPath} />
        ) : null}

        {/* Minimalist survey crosshairs & real city beacon */}
        <g transform={`translate(${chart ? chart.pinX : 200} ${chart ? chart.pinY : 110})`}>
          <line x1="-26" y1="0" x2="-11" y2="0" className="home-memory-crosshair" />
          <line x1="11" y1="0" x2="26" y2="0" className="home-memory-crosshair" />
          <line x1="0" y1="-26" x2="0" y2="-11" className="home-memory-crosshair" />
          <line x1="0" y1="11" x2="0" y2="26" className="home-memory-crosshair" />
          <circle r="15" className="home-memory-pin-ring" />
          <circle r="4.6" className="home-memory-pin-dot" />
        </g>

        {/* Crisp archival double hairline border */}
        <rect x="8" y="8" width="384" height="204" rx="8" className="home-memory-frame" />
      </svg>

      <span className="home-memory-airmail">
        {memory.flagEmoji ? <span className="home-memory-flag">{memory.flagEmoji}</span> : null}
        <span>ATLAS · {memory.countryCode || 'AIR'}</span>
      </span>

      {coordsCaption ? (
        <span className="home-memory-coords" data-memory-coords>
          {coordsCaption}
        </span>
      ) : null}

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
      <PostcardMapPlate memory={memory} dateDay={dateDay} dateMonth={dateMonth} />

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
