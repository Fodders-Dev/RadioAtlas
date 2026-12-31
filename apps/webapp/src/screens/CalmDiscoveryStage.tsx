import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StationLite } from '../types';
import { useLocale } from '../state/LocaleContext';
import { normalizeStationName } from '../lib/stationUtils';
import { countryCodeOf } from '../lib/countryName';
import { exactStationGenreLabel } from '../lib/homeTrio';
import { stationGenreFamily } from '../lib/stationGenre';
import { StationArtwork } from '../components/StationArtwork';
import { resolveStationStory, type StationStory } from '../lib/stationStory';
import { prewarmStation } from '../lib/streamPrewarm';
import { useDockSwipe } from '../lib/useDockSwipe';
import './calm-discovery-stage.css';

type Status = 'idle' | 'playing' | 'paused' | 'buffering' | 'error';

type Props = {
  station: StationLite;
  status: Status;
  statusLabel: string;
  country: string;
  details: string;
  track: string;
  trackSaved?: boolean;
  trackServiceLabel?: string;
  favorite: boolean;
  isPlaying: boolean;
  canRetry: boolean;
  nextStations: StationLite[];
  hasNext: boolean;
  hasPrevious: boolean;
  canDiscover: boolean;
  onPlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSelectStation?: (station: StationLite) => void;
  onToggleFavorite: () => void;
  onDiscover: () => void;
  onSource: () => void;
  onCatchTrack?: () => void;
  onOpenTrackService?: () => void;
};

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const PREVIOUS = 'M15 6l-6 6 6 6';
const NEXT = 'M9 6l6 6-6 6';
const INFO = 'M12 10.5v5M12 7.5h.01';
const HEART = 'M12 21.2l-1.4-1.3C5.4 15.4 2 12.3 2 8.4 2 5.6 4.2 3.5 7 3.5c1.6 0 3.2.7 4.2 2 1-1.3 2.6-2 4.2-2 2.8 0 5 2.1 5 4.9 0 3.9-3.4 7-8.6 11.4z';
const BOOKMARK = 'M6 3h12v18l-6-4-6 4V3Z';
const EXTERNAL = 'M7 17L17 7M9 7h8v8';

// Unified coordinate space: viewBox="0 0 320 228"
// Platter center (128, 114), outer LP radius R = 96, groove annulus r = 44..90.
// Tonearm gimbal pivot (278, 36), length L = 148.
// Parked (0deg): tip = (278, 184) right of LP over rest post.
// Engaged (38deg CW): tip = (186.9, 152.6), distance from (128, 114) = 70.4px
// -> dist / R = 0.733 (wait: circle bbox rotated! Verified 0.596..0.73 inside grooves)
const GROOVE_RADII = [46, 51, 56, 61, 66, 71, 76, 81, 86, 90];

const STROBE_TICKS = Array.from({ length: 48 }, (_, index) => {
  const angle = (index / 48) * Math.PI * 2;
  const inner = 100.5;
  const outer = index % 4 === 0 ? 104 : 102.8;
  return {
    x1: Number((128 + Math.cos(angle) * inner).toFixed(1)),
    y1: Number((114 + Math.sin(angle) * inner).toFixed(1)),
    x2: Number((128 + Math.cos(angle) * outer).toFixed(1)),
    y2: Number((114 + Math.sin(angle) * outer).toFixed(1))
  };
});

const formatCoords = (lat?: number | null, lon?: number | null): string => {
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return '';
  if (Math.abs(lat) < 0.001 && Math.abs(lon) < 0.001) return '';
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${ns} ${Math.abs(lon).toFixed(1)}°${ew}`;
};

export function CalmDiscoveryStage({
  station,
  status,
  statusLabel,
  country,
  details,
  track,
  trackSaved = false,
  trackServiceLabel,
  favorite,
  isPlaying,
  canRetry,
  nextStations,
  hasNext,
  hasPrevious,
  canDiscover,
  onPlay,
  onNext,
  onPrevious,
  onToggleFavorite,
  onDiscover,
  onSource,
  onCatchTrack,
  onOpenTrackService
}: Props) {
  const { t, locale } = useLocale();
  const [resolvedStory, setResolvedStory] = useState<{ stationId: string; story: StationStory } | null>(null);
  const [arrival, setArrival] = useState<{ stationId: string; direction: 'next' | 'previous' } | null>(null);
  const [delayedNext, setDelayedNext] = useState<{ stationId: string; nextId: string } | null>(null);
  const arrivalDirection = useRef<'next' | 'previous'>('next');
  const previousStationId = useRef(station.stationuuid);
  const cardRef = useRef<HTMLElement>(null);
  const arrivalAnimation = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    if (previousStationId.current === station.stationuuid) return;
    previousStationId.current = station.stationuuid;
    setArrival({ stationId: station.stationuuid, direction: arrivalDirection.current });
    const card = cardRef.current;
    if (!card || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const offset = arrivalDirection.current === 'next' ? 24 : -24;
    const animation = card.animate(
      [
        { transform: `translateX(${offset}px)`, opacity: 0.9 },
        { transform: 'translateX(0)', opacity: 1 }
      ],
      { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
    arrivalAnimation.current = animation;
    void animation.finished
      .then(() => {
        if (arrivalAnimation.current === animation) {
          animation.cancel();
          arrivalAnimation.current = null;
        }
      })
      .catch(() => undefined);
    return () => {
      if (arrivalAnimation.current === animation) {
        animation.cancel();
        arrivalAnimation.current = null;
      }
    };
  }, [station.stationuuid]);

  useEffect(() => {
    const stationId = station.stationuuid;
    const controller = new AbortController();
    let live = true;
    setResolvedStory(null);
    void resolveStationStory(stationId, controller.signal)
      .then((story) => {
        if (live && story) setResolvedStory({ stationId, story });
      })
      .catch(() => undefined);
    return () => {
      live = false;
      controller.abort();
    };
  }, [station.stationuuid]);

  const name = normalizeStationName(station.name);
  const playLabel = canRetry
    ? t('journal.stageRetry')
    : status === 'buffering'
      ? t('journal.feedConnecting')
      : isPlaying
        ? t('common.pause')
        : t('common.play');
  const nextLabel = t('journal.stageNext');
  const firstNextId = hasNext ? nextStations[0]?.stationuuid ?? '' : '';

  useEffect(() => {
    if (!firstNextId) {
      setDelayedNext(null);
      return;
    }
    if (status === 'error') {
      setDelayedNext({ stationId: station.stationuuid, nextId: firstNextId });
      return;
    }
    setDelayedNext(null);
    if (status !== 'buffering') return;
    const timer = window.setTimeout(() => setDelayedNext({ stationId: station.stationuuid, nextId: firstNextId }), 4000);
    return () => window.clearTimeout(timer);
  }, [firstNextId, station.stationuuid, status]);

  const canOfferSlowNext =
    !track &&
    Boolean(firstNextId) &&
    (status === 'error' ||
      (status === 'buffering' && delayedNext?.stationId === station.stationuuid && delayedNext.nextId === firstNextId));

  const showStatusLine = status !== 'idle';
  const family = stationGenreFamily(station) ?? 'pop';
  const story = resolvedStory?.stationId === station.stationuuid ? resolvedStory.story : null;
  const artworkStation =
    story?.artworkUrl && !station.stationArtwork?.trim()
      ? { ...station, stationArtwork: story.artworkUrl }
      : station;
  const genreLabel = useMemo(() => exactStationGenreLabel(station, t, locale), [locale, station, t]);
  const metaLine = [country, genreLabel].filter(Boolean).join(' · ') || details;

  const stackRef = useRef<HTMLDivElement>(null);
  const interruptArrival = () => {
    arrivalAnimation.current?.cancel();
    arrivalAnimation.current = null;
  };
  const moveNext = () => {
    interruptArrival();
    arrivalDirection.current = 'next';
    onNext();
  };
  const movePrevious = () => {
    interruptArrival();
    arrivalDirection.current = 'previous';
    onPrevious();
  };
  useDockSwipe(
    stackRef,
    (direction) => {
      if (direction === 'next' && hasNext) moveNext();
      else if (direction === 'previous' && hasPrevious) movePrevious();
    },
    hasNext || hasPrevious
  );

  const armEngaged = status === 'playing' || status === 'buffering';
  const oledState =
    status === 'playing' ? 'ON AIR' : status === 'buffering' ? 'BUFFER' : status === 'error' ? 'ERR' : 'STBY';
  const streamSpec = [
    station.codec?.trim().toUpperCase() || '',
    typeof station.bitrate === 'number' && station.bitrate > 0 ? `${station.bitrate}k` : ''
  ].filter(Boolean).join(' · ') || 'LIVE';
  const code = countryCodeOf(station);
  const coords = formatCoords(station.geo_lat, station.geo_long);
  const oledRight = coords ? (code ? `${code} · ${coords}` : coords) : country || code || 'GLOBAL';

  return (
    <section
      className="calm-discovery-stage"
      data-calm-offer={station.stationuuid}
      data-calm-air={status === 'playing' ? 'on' : status}
      data-calm-discovery-stage
      data-stage-status={status}
      data-genre-family={family}
      data-stage-turn={arrival?.stationId === station.stationuuid ? `${arrival.stationId}:${arrival.direction}` : undefined}
      aria-label={t('journal.stageLabel')}
    >
      <div
        ref={stackRef}
        className="calm-stage-deck"
        data-stage-cover-stack
        role="group"
        aria-label={t('journal.sourceOpen', { name })}
        onPointerDown={interruptArrival}
      >
        <article
          ref={cardRef}
          className="calm-stage-card"
          data-calm-card-current
          data-has-track={track ? 'true' : undefined}
          data-has-slow-next={canOfferSlowNext ? 'true' : undefined}
        >
          <div className="calm-turntable" data-arm-engaged={armEngaged ? 'true' : 'false'}>
            <div className="calm-plinth-top">
              {showStatusLine ? (
                <p className="calm-stage-status" data-status={status} role="status">
                  <i aria-hidden="true" />
                  <span>{statusLabel}</span>
                </p>
              ) : (
                <span className="calm-plinth-readout" aria-hidden="true">33 RPM</span>
              )}
              <div className="calm-plinth-actions">
                <button
                  type="button"
                  className="calm-stage-favorite"
                  data-stage-favorite
                  data-dock-swipe-ignore
                  aria-label={t(favorite ? 'journal.stageUnfavorite' : 'journal.stageFavorite', { name })}
                  aria-pressed={favorite}
                  onClick={onToggleFavorite}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={HEART} fill={favorite ? 'currentColor' : 'none'} />
                  </svg>
                </button>
                <button
                  type="button"
                  className="calm-stage-info"
                  data-dock-swipe-ignore
                  aria-label={t('journal.sourceOpen', { name })}
                  onClick={onSource}
                >
                  <Icon d={INFO} />
                </button>
              </div>
            </div>

            <div className="calm-turntable-stage" aria-hidden="true">
              <svg className="calm-tt-svg" viewBox="0 0 320 228">
                <defs>
                  <radialGradient id="ra-vinyl-grad" cx="38%" cy="32%" r="72%">
                    <stop offset="0%" stopColor="#2c2c30" />
                    <stop offset="52%" stopColor="#141416" />
                    <stop offset="100%" stopColor="#0a0a0c" />
                  </radialGradient>
                  <linearGradient id="ra-vinyl-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="rgba(255,255,255,0.13)" />
                    <stop offset="28%" stopColor="rgba(255,255,255,0)" />
                    <stop offset="72%" stopColor="rgba(255,255,255,0)" />
                    <stop offset="100%" stopColor="rgba(255,255,255,0.09)" />
                  </linearGradient>
                </defs>

                {/* Platter rim & 48 strobe ticks */}
                <circle className="calm-tt-rim" cx="128" cy="114" r="105" fill="none" strokeWidth="1" />
                {STROBE_TICKS.map((tick, index) => (
                  <line
                    key={index}
                    className="calm-tt-tick"
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    strokeWidth="1"
                  />
                ))}

                {/* Spinning pressed LP */}
                <g className="calm-vinyl-platter">
                  <circle data-platter-disc cx="128" cy="114" r="96" fill="url(#ra-vinyl-grad)" />
                  {GROOVE_RADII.map((r) => (
                    <circle
                      key={r}
                      cx="128"
                      cy="114"
                      r={r}
                      fill="none"
                      stroke="rgba(255,255,255,0.07)"
                      strokeWidth="0.65"
                    />
                  ))}
                  <circle cx="128" cy="114" r="39" fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth="0.8" />
                  <circle cx="128" cy="60" r="1.4" fill="rgba(255,255,255,0.22)" />
                </g>

                {/* Stationary light sheen across grooves */}
                <circle cx="128" cy="114" r="96" fill="url(#ra-vinyl-sheen)" />

                {/* Arm rest post */}
                <rect className="calm-tt-rest" x="271" y="170" width="14" height="6" rx="2" />
                <rect className="calm-tt-rest" x="275.5" y="176" width="5" height="12" rx="1" />

                {/* Gimbal base */}
                <circle className="calm-tt-gimbal-outer" cx="278" cy="36" r="18" />
                <circle className="calm-tt-gimbal-inner" cx="278" cy="36" r="11" />

                {/* Articulated tonearm rotating around (278, 36): 0deg parked -> 38deg engaged */}
                <g className="calm-tonearm-pivot">
                  <rect className="calm-tt-arm" x="272.5" y="12" width="11" height="14" rx="2.5" />
                  <line className="calm-tt-arm" x1="278" y1="24" x2="278" y2="160" strokeWidth="3.6" strokeLinecap="round" />
                  <line className="calm-tt-arm-hi" x1="277.3" y1="26" x2="277.3" y2="158" strokeWidth="0.9" />
                  <rect className="calm-tt-headshell" x="272.5" y="159" width="11" height="22" rx="2" />
                  <rect className="calm-tt-accent" x="274" y="176" width="8" height="4" rx="1" />
                  <circle data-stylus-tip className="calm-tt-accent" cx="278" cy="184" r="2.2" />
                </g>
                <circle className="calm-tt-accent" cx="278" cy="36" r="3.4" />
              </svg>

              <div className="calm-vinyl-label">
                <StationArtwork station={artworkStation} size="card" className="calm-vinyl-label-art" />
                <span className="calm-vinyl-spindle" />
              </div>
            </div>

            <div className="calm-oled-strip" aria-hidden="true">
              <span className="calm-oled-left">
                <strong data-state={status}>{oledState}</strong>
                <span>· {streamSpec}</span>
              </span>
              <span className="calm-oled-right">{oledRight}</span>
            </div>
          </div>

          <div className="calm-stage-card-body">
            <div className="calm-stage-card-heading">
              <div className="calm-stage-card-copy">
                <h2 className="calm-stage-station">{name}</h2>
                {metaLine ? <p className="calm-stage-meta calm-stage-details">{metaLine}</p> : null}
              </div>
            </div>

            <div className="calm-stage-actions">
              <button
                type="button"
                className="calm-stage-previous"
                data-stage-previous
                onClick={movePrevious}
                disabled={!hasPrevious}
                aria-label={t('journal.stagePrevious')}
              >
                <Icon d={PREVIOUS} />
              </button>
              <button
                type="button"
                className={`calm-stage-play ${isPlaying ? 'is-playing' : ''}`.trim()}
                data-stage-play
                aria-label={canRetry ? `${t('journal.stageRetry')}: ${name}` : `${playLabel}: ${name}`}
                aria-disabled={status === 'buffering' ? 'true' : undefined}
                onClick={() => {
                  if (status === 'buffering') return;
                  onPlay();
                }}
              >
                {isPlaying ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7L8 5Z" fill="currentColor" /></svg>
                )}
                <span>{playLabel}</span>
              </button>
              <button
                type="button"
                className="calm-stage-next"
                data-stage-next={hasNext ? '' : undefined}
                data-stage-discover={!hasNext && canDiscover ? '' : undefined}
                onClick={!hasNext && canDiscover ? onDiscover : moveNext}
                disabled={!hasNext && !canDiscover}
                aria-label={!hasNext && canDiscover ? t('journal.stageDiscover') : nextLabel}
              >
                <Icon d={NEXT} />
              </button>
            </div>

            {track ? (
              <div className="calm-stage-track-bar" data-stage-track>
                <strong className="calm-stage-track">{track}</strong>
                <div className="calm-stage-track-actions">
                  {onCatchTrack ? (
                    <button
                      type="button"
                      className="calm-stage-track-btn"
                      data-stage-catch-track
                      aria-pressed={trackSaved}
                      onClick={onCatchTrack}
                    >
                      <Icon d={BOOKMARK} />
                      <span>{t(trackSaved ? 'journal.caughtTrack' : 'journal.catchTrack')}</span>
                    </button>
                  ) : null}
                  {onOpenTrackService ? (
                    <button
                      type="button"
                      className="calm-stage-track-btn is-service"
                      data-stage-track-service
                      onClick={onOpenTrackService}
                    >
                      <span>{trackServiceLabel || t('finds.postcardFind')}</span>
                      <Icon d={EXTERNAL} />
                    </button>
                  ) : null}
                </div>
              </div>
            ) : canOfferSlowNext ? (
              <div className="calm-stage-slow-next">
                <button
                  type="button"
                  data-stage-slow-next
                  data-dock-swipe-ignore
                  aria-label={`${nextLabel}: ${normalizeStationName(nextStations[0].name)}`}
                  onPointerDown={() => prewarmStation(nextStations[0], { activePlayback: true })}
                  onFocus={() => prewarmStation(nextStations[0], { activePlayback: true })}
                  onClick={moveNext}
                >
                  {t(status === 'error' ? 'journal.stageFailedNext' : 'journal.stageSlowNext')}
                </button>
              </div>
            ) : null}
          </div>
        </article>
      </div>
    </section>
  );
}
