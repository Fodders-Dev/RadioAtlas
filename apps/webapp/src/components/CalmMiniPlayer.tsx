import { useEffect, useRef, useState } from 'react';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import { useLocale } from '../state/LocaleContext';
import { resolveNowPlayingTrust } from '../lib/trackTrust';
import { normalizeStationName } from '../lib/stationUtils';
import { localizedCountry } from '../lib/countryName';
import { stationGenreFamily } from '../lib/stationGenre';
import { resolveCalmMiniCopy } from '../lib/calmMiniSubtitle';
import { prewarmStation } from '../lib/streamPrewarm';
import { StationArtwork } from './StationArtwork';
import { ThemeActionIcon } from './ThemeActionIcon';
import { useDockSwipe } from '../lib/useDockSwipe';
import { triggerHaptic } from '../lib/telegram';
import type { StationLite } from '../types';

export function CalmMiniPlayer({ onOpenFeedPlayer }: { onOpenFeedPlayer: (station: StationLite) => void }) {
  const { player, queue, nowPlaying, nowPlayingStatus, copyTrack, playStation, playNext, playPrevious } = usePlayback();
  const { trackHistory, isFavorite, toggleFavorite } = useLibrary();
  const { winamp, activeSection } = useShell();
  const { t, locale } = useLocale();
  const station = player.current ?? player.pending;
  const barRef = useRef<HTMLElement>(null);
  const visible = Boolean(station) && !winamp.expanded && activeSection !== 'feed';
  const [stageVisible, setStageVisible] = useState(false);

  useDockSwipe(barRef, direction => {
    triggerHaptic('light');
    if (direction === 'next') playNext();
    else playPrevious();
  }, visible);

  const activeIndex = station ? queue.items.findIndex(item => item.stationuuid === station.stationuuid) : -1;
  const nextQueued = activeIndex >= 0 ? queue.items[activeIndex + 1] : null;
  const nextQueuedId = nextQueued?.stationuuid ?? '';

  useEffect(() => {
    if (!visible || !station || activeSection === 'home') return;
    prewarmStation(nextQueued, {
      activePlayback: player.isPlaying || player.status === 'buffering'
    });
  }, [activeSection, nextQueued, nextQueuedId, player.isPlaying, player.status, station, visible]);

  useEffect(() => {
    if (!visible || activeSection !== 'home' || typeof IntersectionObserver === 'undefined') {
      setStageVisible(false);
      return;
    }
    const target = document.querySelector('[data-calm-discovery-stage]');
    if (!target) {
      setStageVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0];
        if (entry) {
          setStageVisible(entry.isIntersecting && entry.intersectionRatio >= 0.25);
        }
      },
      { threshold: [0, 0.25, 0.6] }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeSection, visible]);

  const trust = resolveNowPlayingTrust({
    station,
    track: nowPlaying,
    metadataStatus: nowPlayingStatus,
    playerStatus: player.status,
    failure: player.failure
  });
  if (!station || !visible) return null;

  const track = trust.track;
  const stationName = normalizeStationName(station.name);
  const family = stationGenreFamily(station);
  const copy = resolveCalmMiniCopy({
    stationName,
    track,
    playerStatus: player.status,
    isPlaying: player.isPlaying,
    country: localizedCountry(station, locale),
    genre: family ? t(`mapExplorer.families.${family}`) : '',
    labels: {
      error: t('calm.error'),
      buffering: t('dock.buffering'),
      paused: t('calm.paused'),
      onAir: t('journal.nowOnAir')
    }
  });
  const saved = Boolean(track && trackHistory.some(f => f.stationId === station.stationuuid && f.track === track));

  return (
    <section
      ref={barRef}
      className="calm-mini"
      data-calm-player
      data-status={player.status}
      data-stage-visible={stageVisible ? 'true' : undefined}
      aria-label={t('calm.player')}
    >
      <button className="calm-mini-info" onClick={() => onOpenFeedPlayer(station)} aria-label={t('calm.openFeedPlayer')}>
        <StationArtwork station={station} size="dock" />
        <span>
          <strong>{copy.title}</strong>
          <small>
            <i data-live={player.isPlaying} aria-hidden="true" />
            {copy.subtitle}
          </small>
        </span>
      </button>
      {track && (
        <button
          className="calm-icon calm-capture"
          data-dock-swipe-ignore
          aria-label={t(saved ? 'calm.saved' : 'calm.save')}
          aria-pressed={saved}
          onClick={() => {
            void copyTrack();
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 3h12v18l-6-4-6 4V3Z" />
          </svg>
        </button>
      )}
      <button
        className="calm-icon calm-mini-favorite"
        data-dock-swipe-ignore
        aria-label={t(isFavorite(station.stationuuid) ? 'journal.sourceUnfavorite' : 'journal.sourceFavorite')}
        aria-pressed={isFavorite(station.stationuuid)}
        onClick={() => {
          triggerHaptic();
          toggleFavorite(station);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
        </svg>
      </button>
      <button
        className="calm-icon calm-mini-play"
        data-dock-swipe-ignore
        aria-label={t(player.status === 'error' ? 'dock.retry' : player.isPlaying ? 'common.pause' : 'common.play')}
        onClick={() => {
          if (player.status === 'error') playStation(station);
          else void player.toggle();
        }}
      >
        <ThemeActionIcon name={player.isPlaying ? 'pause' : 'play'}>
          <path d={player.isPlaying ? 'M7 5h4v14H7zm6 0h4v14h-4z' : 'M8 5v14l11-7z'} />
        </ThemeActionIcon>
      </button>
      <button
        className="calm-icon calm-mini-next"
        data-dock-swipe-ignore
        aria-label={t('common.next')}
        onPointerDown={() => prewarmStation(nextQueued, { activePlayback: true })}
        onFocus={() => prewarmStation(nextQueued, { activePlayback: true })}
        onClick={() => {
          triggerHaptic('light');
          playNext();
        }}
      >
        <ThemeActionIcon name="next">
          <path d="m5 5 10 7-10 7V5Zm12 0h2v14h-2V5Z" />
        </ThemeActionIcon>
      </button>
    </section>
  );
}
