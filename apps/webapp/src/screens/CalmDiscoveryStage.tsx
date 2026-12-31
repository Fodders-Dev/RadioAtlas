import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StationLite } from '../types';
import { useLocale } from '../state/LocaleContext';
import { normalizeStationName } from '../lib/stationUtils';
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

// Realistic LP groove radii (in 0..200 viewBox centered at 100,100), grouped into
// 4 subtle track bands separated by smooth glossy land gaps.
const buildGrooveRadii = (): number[] => {
  const bands: Array<[number, number, number]> = [
    [41, 51, 2.0],
    [54, 67, 1.9],
    [70, 82, 1.9],
    [85, 93, 2.0]
  ];
  const radii: number[] = [];
  for (const [start, end, step] of bands) {
    for (let r = start; r <= end; r += step) {
      radii.push(Number(r.toFixed(1)));
    }
  }
  return radii;
};

const GROOVE_RADII = buildGrooveRadii();

const STROBE_TICKS = Array.from({ length: 48 }, (_, index) => {
  const angle = (index * Math.PI * 2) / 48;
  const inner = 96.2;
  const outer = index % 4 === 0 ? 98.4 : 97.6;
  return {
    x1: Number((100 + Math.cos(angle) * inner).toFixed(2)),
    y1: Number((100 + Math.sin(angle) * inner).toFixed(2)),
    x2: Number((100 + Math.cos(angle) * outer).toFixed(2)),
    y2: Number((100 + Math.sin(angle) * outer).toFixed(2)),
    major: index % 4 === 0
  };
});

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
    const offset = arrivalDirection.current === 'next' ? 28 : -28;
    const animation = card.animate(
      [
        { transform: `translateX(${offset}px)`, opacity: 0.86 },
        { transform: 'translateX(0)', opacity: 1 }
      ],
      { duration: 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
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
            <div className="calm-vinyl-wrap" aria-hidden="true">
              <svg className="calm-platter-rim" viewBox="0 0 200 200">
                <circle cx="100" cy="100" r="98.8" fill="none" stroke="rgba(218, 206, 186, 0.24)" strokeWidth="0.9" />
                {STROBE_TICKS.map((tick, i) => (
                  <line
                    key={i}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    stroke={tick.major ? 'rgba(232, 222, 204, 0.42)' : 'rgba(218, 206, 186, 0.2)'}
                    strokeWidth={tick.major ? '1.1' : '0.65'}
                  />
                ))}
              </svg>

              <div className="calm-vinyl-platter">
                <svg className="calm-vinyl-grooves" viewBox="0 0 200 200">
                  <circle cx="100" cy="100" r="94.8" fill="#101113" />
                  <circle cx="100" cy="100" r="94.4" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
                  {GROOVE_RADII.map((r) => (
                    <circle
                      key={r}
                      cx="100"
                      cy="100"
                      r={r}
                      fill="none"
                      stroke="rgba(255, 250, 240, 0.085)"
                      strokeWidth="0.45"
                    />
                  ))}
                  {/* Deadwax runout gloss ring */}
                  <circle cx="100" cy="100" r="39.2" fill="none" stroke="rgba(255,250,240,0.06)" strokeWidth="2.2" />
                  <circle cx="100" cy="100" r="37.4" fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth="0.9" />
                </svg>

                <div className="calm-vinyl-label">
                  <StationArtwork station={artworkStation} size="md" className="calm-vinyl-label-art" priority />
                  <span className="calm-vinyl-spindle" />
                </div>
              </div>

              {/* Stationary anisotropic specular reflection: physically anchored light */}
              <div className="calm-vinyl-sheen" />
            </div>

            {/* Articulated tonearm pivoted cleanly on its gimbal mount */}
            <svg className="calm-tonearm" viewBox="0 0 120 220" aria-hidden="true">
              {/* Rest cradle */}
              <path d="M98 118h11v4H98z" fill="#3a342f" />
              {/* Gimbal base plate */}
              <circle cx="88" cy="36" r="19" fill="#23201d" stroke="rgba(235,224,205,0.22)" strokeWidth="1" />
              <circle cx="88" cy="36" r="13.5" fill="#181513" />
              {/* Rotating arm group pivoted at gimbal center (88,36) */}
              <g className="calm-tonearm-pivot">
                {/* Counterweight */}
                <rect x="81.5" y="10" width="13" height="16" rx="2.2" fill="#46413c" stroke="rgba(255,248,232,0.24)" strokeWidth="0.7" />
                <rect x="81.5" y="14" width="13" height="2" fill="#a89e8e" opacity="0.55" />
                {/* Gimbal ring cap */}
                <circle cx="88" cy="36" r="7.5" fill="#b8aea0" />
                <circle cx="88" cy="36" r="3.4" fill="#2b2622" />
                {/* Tapered satin metallic arm tube */}
                <path d="M85.8 36L90.2 36L89.1 142L86.9 142Z" fill="#cdc4b6" />
                {/* Subtle angled offset headshell */}
                <g transform="translate(88 141) rotate(22)">
                  <path d="M-3.4 -2h6.8l1.2 18h-9.2z" fill="#1f1c1a" stroke="rgba(235,224,205,0.32)" strokeWidth="0.75" />
                  <path d="M3.2 4h5" stroke="#c8bfb0" strokeWidth="1.2" strokeLinecap="round" />
                  <circle cx="0" cy="13.5" r="1.15" fill="#e5d4b6" />
                </g>
              </g>
            </svg>

            <button
              className="calm-stage-favorite"
              data-stage-favorite
              data-dock-swipe-ignore
              type="button"
              aria-pressed={favorite}
              aria-label={t(favorite ? 'journal.stageUnfavorite' : 'journal.stageFavorite', { name })}
              onClick={onToggleFavorite}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={HEART} fill={favorite ? 'currentColor' : 'none'} />
              </svg>
            </button>

            {showStatusLine && (
              <span className="calm-stage-status calm-turntable-status" aria-live="polite">
                <i aria-hidden="true" />
                {statusLabel}
              </span>
            )}
          </div>

          <div className="calm-stage-card-body">
            <div className="calm-stage-card-heading">
              <div className="calm-stage-card-copy">
                <h2 className="calm-stage-station" title={name}>{name}</h2>
                {metaLine && <span className="calm-stage-details">{metaLine}</span>}
              </div>
              <button
                className="calm-stage-info"
                data-dock-swipe-ignore
                type="button"
                onClick={onSource}
                aria-label={t('journal.sourceOpen', { name })}
                title={t('journal.sourceOpen', { name })}
              >
                <Icon d={INFO} />
              </button>
            </div>

            <div className="calm-stage-actions" data-dock-swipe-ignore>
              <button
                className="calm-stage-prev"
                data-stage-previous
                type="button"
                onClick={movePrevious}
                disabled={!hasPrevious}
                aria-label={t('journal.feedPrev')}
              >
                <Icon d={PREVIOUS} />
              </button>
              <button
                className="calm-stage-play"
                data-stage-play
                type="button"
                onClick={onPlay}
                aria-disabled={status === 'buffering' || undefined}
                aria-label={`${playLabel}: ${name}`}
              >
                <span aria-hidden="true">{canRetry ? '↻' : isPlaying ? 'Ⅱ' : '▶'}</span>
                <span>{playLabel}</span>
              </button>
              {hasNext ? (
                <button
                  className="calm-stage-next"
                  data-stage-next
                  type="button"
                  onPointerDown={() => prewarmStation(nextStations[0], { activePlayback: true })}
                  onFocus={() => prewarmStation(nextStations[0], { activePlayback: true })}
                  onClick={moveNext}
                  aria-label={`${nextLabel}: ${normalizeStationName(nextStations[0]?.name ?? '')}`}
                >
                  <Icon d={NEXT} />
                </button>
              ) : (
                <button
                  className="calm-stage-next"
                  data-stage-discover
                  type="button"
                  onClick={onDiscover}
                  disabled={!canDiscover}
                  aria-label={t('journal.stageDiscover')}
                >
                  <Icon d={NEXT} />
                </button>
              )}
            </div>

            {canOfferSlowNext && (
              <button
                type="button"
                className="calm-stage-slow-next"
                data-stage-slow-next
                data-dock-swipe-ignore
                aria-label={`${nextLabel}: ${normalizeStationName(nextStations[0].name)}`}
                onPointerDown={() => prewarmStation(nextStations[0], { activePlayback: true })}
                onFocus={() => prewarmStation(nextStations[0], { activePlayback: true })}
                onClick={moveNext}
              >
                <span>{nextLabel} · {normalizeStationName(nextStations[0].name)}</span>
                <Icon d={NEXT} />
              </button>
            )}

            {track && (
              <div className="calm-stage-track-bar" data-stage-track-bar data-dock-swipe-ignore>
                <p className="calm-stage-track" title={track}>{track}</p>
                {(onCatchTrack || onOpenTrackService) && (
                  <div className="calm-stage-track-actions">
                    {onCatchTrack && (
                      <button
                        type="button"
                        className="calm-stage-track-btn"
                        data-stage-catch-track
                        aria-pressed={trackSaved}
                        aria-label={t(trackSaved ? 'calm.saved' : 'calm.save')}
                        onClick={onCatchTrack}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d={BOOKMARK} fill={trackSaved ? 'currentColor' : 'none'} />
                        </svg>
                        <span>{t(trackSaved ? 'journal.caughtTrack' : 'journal.catchTrack')}</span>
                      </button>
                    )}
                    {onOpenTrackService && (
                      <button
                        type="button"
                        className="calm-stage-track-btn calm-stage-track-service"
                        data-stage-open-service
                        aria-label={trackServiceLabel || t('journal.openTrackInService')}
                        onClick={onOpenTrackService}
                      >
                        <span>{trackServiceLabel || t('finds.postcardFind')}</span>
                        <Icon d={EXTERNAL} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
