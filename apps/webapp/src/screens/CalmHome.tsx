import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StationLite } from '../types';
import type { CatalogMoodRail } from '../domain/contracts';
import { useCatalog } from '../state/CatalogContext';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import { useLocale } from '../state/LocaleContext';
import { isAiAssistantEnabled } from '../lib/aiChat';
import { normalizeStationName } from '../lib/stationUtils';
import { stationGenreFamily } from '../lib/stationGenre';
import { isMusicShowcaseStation, scoreMusicShowcaseStation } from '../lib/musicShowcaseFilter';
import { exactStationGenreLabel, pickHomeTrio } from '../lib/homeTrio';
import { localizedCountry } from '../lib/countryName';
import { CalmLiraFace } from '../components/CalmLiraFace';
import { StationArtwork } from '../components/StationArtwork';
import { CalmSourceSheet } from './CalmSourceSheet';
import { CalmDiscoveryStage } from './CalmDiscoveryStage';
import { HomeMemoryCard } from './HomeMemoryCard';
import { pickHomeMemory } from '../lib/homeMemory';
import { prewarmStations } from '../lib/streamPrewarm';
import { resolveNowPlayingTrust } from '../lib/trackTrust';
import { cleanTrackQuery } from '../lib/musicServiceLinks';
import { useTrackServiceOpener } from '../components/TrackServiceMenu';
import { diversifyCalmPoolByCountry } from './calmHomeStations';
import { reportFindAction } from '../lib/findActions';
import type { TrackHistoryItem } from '../state/radio/types';
import './calm-home-wave.css';
import './calm-home-poster.css';

// Delete-first Home: one analog vinyl receiver, three genuinely distinct
// stations right beside/under it, a 1-tap «All genres» entry, and a quiet
// personal section ONLY when the listener has real saved history.
// Browsing never changes audio; only explicit Play does.

type Props = {
  station: StationLite;
  stations: StationLite[];
  discoveryStations: StationLite[];
  moodRails: CatalogMoodRail[];
  onPlay: (station: StationLite, playlist: StationLite[], source: string) => void;
  onSearch: (query: string) => void;
};

type DiscoveryVisit = { seed: number; scrollY?: number; trioOffset?: number };
let discoveryVisit: DiscoveryVisit | undefined;
const resumeDiscovery = (seed: number): DiscoveryVisit => {
  if (!discoveryVisit || discoveryVisit.seed !== seed) {
    discoveryVisit = { seed, trioOffset: 0 };
  }
  return discoveryVisit;
};

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);
const ARROW = 'M5 12h14M14 7l5 5-5 5';
const REFRESH = 'M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5';

const dedupe = (list: StationLite[]) => [...new Map(list.map((s) => [s.stationuuid, s])).values()];

export function CalmHome({ station, stations, discoveryStations, onPlay, onSearch }: Props) {
  const { t, locale } = useLocale();
  const { fetchStationById } = useCatalog();
  const { player, nowPlaying, nowPlayingStatus, copyTrack, queue, playNext, playPrevious, playStation } = usePlayback();
  const { trackHistory, knownStations, favorites, playbackHistory, isStationHiddenFromRecommendations, isFavorite, toggleFavorite } = useLibrary();
  const { setActiveSection, openLibraryTab, homeState, setGlobeFocusStationId, setSkinLabOpen, requestChat, openSearchGenres } = useShell();
  const { preferredShortLabel, openTrackInService, pickerModal } = useTrackServiceOpener();
  const [discovery] = useState(() => resumeDiscovery(homeState.sessionSeed));
  const [trioOffset, setTrioOffset] = useState(() => discovery.trioOffset ?? 0);
  const [source, setSource] = useState<StationLite | null>(null);
  const [sourceFind, setSourceFind] = useState<TrackHistoryItem | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState(false);
  const memoryRequestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const playbackEpochRef = useRef(0);
  const playbackSig = `${player.current?.stationuuid ?? ''}|${player.pending?.stationuuid ?? ''}|${player.isPlaying ? '1' : '0'}`;
  const lastPlaybackSigRef = useRef(playbackSig);
  if (lastPlaybackSigRef.current !== playbackSig) {
    lastPlaybackSigRef.current = playbackSig;
    playbackEpochRef.current += 1;
  }

  useLayoutEffect(() => {
    window.scrollTo({ top: discovery.scrollY || 0, behavior: 'instant' });
    return () => {
      discovery.scrollY = window.scrollY;
    };
  }, [discovery]);

  useEffect(() => {
    discovery.trioOffset = trioOffset;
  }, [discovery, trioOffset]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      memoryRequestIdRef.current += 1;
    };
  }, []);

  // Frozen for the visit: play, save, and capture never reshuffle the deck.
  const [visit] = useState(() => {
    const basePool = dedupe([station, ...stations, ...discoveryStations])
      .filter((s) => !isStationHiddenFromRecommendations(s.stationuuid) && s.lastcheckok !== 0);
    const musicPool = basePool.filter((s) => isMusicShowcaseStation(s));
    const rawPool = musicPool.length >= 4 ? musicPool : basePool;
    const stationIsGolden =
      rawPool[0]?.stationuuid === station.stationuuid &&
      isMusicShowcaseStation(station) &&
      Boolean(stationGenreFamily(station));
    let pool = rawPool;
    if (!stationIsGolden && rawPool.length > 1) {
      const bestLead =
        [...rawPool]
          .filter((candidate) => Boolean(stationGenreFamily(candidate)))
          .sort((a, b) => scoreMusicShowcaseStation(b) - scoreMusicShowcaseStation(a))[0] ??
        [...rawPool].sort((a, b) => scoreMusicShowcaseStation(b) - scoreMusicShowcaseStation(a))[0];
      if (bestLead && bestLead.stationuuid !== rawPool[0]?.stationuuid) {
        pool = [bestLead, ...rawPool.filter((item) => item.stationuuid !== bestLead.stationuuid)];
      }
    }
    pool = diversifyCalmPoolByCountry(pool);
    return {
      station: pool[0] ?? station,
      pool,
      trioFavorites: favorites,
      trioHistory: playbackHistory,
      finds: trackHistory.slice(0, 1),
      memory: pickHomeMemory({ trackHistory, knownStations, sessionSeed: homeState.sessionSeed, locale })
    };
  });
  const [trioExcludeId, setTrioExcludeId] = useState(() => visit.station.stationuuid);

  const listener = player.pending ?? player.current ?? null;
  const offer = listener ?? visit.station;
  const onAir = player.current?.stationuuid === offer.stationuuid && player.isPlaying && !player.pending;
  const listenerStatus = !listener
    ? 'idle'
    : player.status === 'error'
      ? 'error'
      : listener && player.pending?.stationuuid === listener.stationuuid && player.status === 'buffering'
        ? 'buffering'
        : player.isPlaying && player.current?.stationuuid === listener.stationuuid
          ? 'playing'
          : player.status === 'buffering'
            ? 'buffering'
            : 'paused';
  const listenerStatusLabel =
    listenerStatus === 'error'
      ? t('journal.feedFailed')
      : listenerStatus === 'playing'
        ? t('journal.nowOnAir')
        : listenerStatus === 'buffering'
          ? t('journal.feedConnecting')
          : t('journal.nowPaused');

  const liveTrust = resolveNowPlayingTrust({
    station: offer,
    track: nowPlaying,
    metadataStatus: nowPlayingStatus,
    playerStatus: player.status,
    failure: player.failure
  });
  const liveTrack = onAir && liveTrust.track ? liveTrust.track : '';
  const liveTrackSaved = Boolean(
    liveTrack && trackHistory.some((item) => item.stationId === offer.stationuuid && item.track === liveTrack)
  );

  const queueIndex = listener ? queue.items.findIndex((item) => item.stationuuid === listener.stationuuid) : -1;
  const queueOwnsListener = queueIndex >= 0;
  const stageDeck = queueOwnsListener ? queue.items : visit.pool;
  const stageIndex = queueOwnsListener
    ? queueIndex
    : Math.max(0, stageDeck.findIndex((item) => item.stationuuid === offer.stationuuid));
  const stageNext = stageDeck.slice(stageIndex + 1, stageIndex + 4);
  const stageHasNext = stageIndex >= 0 && stageIndex < stageDeck.length - 1;
  const stageNextFirstId = stageNext[0]?.stationuuid ?? '';
  const stageNextSecondId = stageNext[1]?.stationuuid ?? '';
  const stageNextThirdId = stageNext[2]?.stationuuid ?? '';
  const offerId = offer.stationuuid;
  const prewarmTargetsRef = useRef<{ offer: StationLite; next: StationLite[] }>({ offer, next: stageNext });
  prewarmTargetsRef.current = { offer, next: stageNext };

  useEffect(() => {
    const activePlayback = onAir || listenerStatus === 'buffering';
    const { offer: currentOffer, next } = prewarmTargetsRef.current;
    const targets = activePlayback ? next.slice(0, 3) : [currentOffer, ...next.slice(0, 2)];
    prewarmStations(targets, { activePlayback });
  }, [listenerStatus, offerId, onAir, stageNextFirstId, stageNextSecondId, stageNextThirdId]);

  const stagePrevious = stageIndex > 0;
  const historyIndex = playbackHistory.map((item) => item.stationuuid).lastIndexOf(offer.stationuuid);
  const canGoPrevious =
    queueOwnsListener && queue.sourceId !== 'history'
      ? queueIndex > 0
      : queueOwnsListener
        ? historyIndex > 0
        : stagePrevious;

  const trio = useMemo(
    () =>
      pickHomeTrio({
        pool: visit.pool,
        excludeId: trioExcludeId,
        offset: trioOffset,
        favorites: visit.trioFavorites,
        playbackHistory: visit.trioHistory,
        count: 3
      }),
    [trioExcludeId, trioOffset, visit.pool, visit.trioFavorites, visit.trioHistory]
  );

  const startHomeDeck = (selected = visit.station) =>
    playStation(selected, {
      playlist: visit.pool,
      sourceId: 'home-calm',
      sourceLabel: t('journal.stageQueue')
    });

  const openNewDeck = () => {
    const nextDeck = visit.pool.filter((item) => item.stationuuid !== offer.stationuuid);
    const first = nextDeck[0];
    if (first) playStation(first, { playlist: nextDeck, sourceId: 'home-calm', sourceLabel: t('journal.stageQueue') });
  };

  const playMemoryStation = (target: StationLite) => {
    if (queue.items.length > 0) {
      const existingIdx = queue.items.findIndex((item) => item.stationuuid === target.stationuuid);
      if (existingIdx >= 0) {
        queue.playAtIndex(existingIdx);
        return;
      }
      onPlay(target, [target, ...queue.items.filter((item) => item.stationuuid !== target.stationuuid)], 'home-memory');
      return;
    }
    onPlay(target, [target, ...visit.pool.filter((item) => item.stationuuid !== target.stationuuid)], 'home-memory');
  };

  const handleMemoryListen = async () => {
    const memory = visit.memory;
    if (!memory) return;
    if (player.current?.stationuuid === memory.find.stationId && player.isPlaying && !player.pending) {
      memoryRequestIdRef.current += 1;
      void player.toggle();
      return;
    }
    setMemoryError(false);
    if (memory.station?.url_resolved) {
      memoryRequestIdRef.current += 1;
      reportFindAction(memory.find, 'station', 'home');
      playMemoryStation(memory.station);
      return;
    }
    const requestId = ++memoryRequestIdRef.current;
    const epochAtStart = playbackEpochRef.current;
    setMemoryBusy(true);
    try {
      const resolved = await fetchStationById(memory.find.stationId);
      if (!mountedRef.current || requestId !== memoryRequestIdRef.current || playbackEpochRef.current !== epochAtStart) {
        return;
      }
      if (!resolved || !resolved.url_resolved) {
        setMemoryError(true);
        return;
      }
      reportFindAction(memory.find, 'station', 'home');
      playMemoryStation(resolved);
    } catch {
      if (mountedRef.current && requestId === memoryRequestIdRef.current && playbackEpochRef.current === epochAtStart) {
        setMemoryError(true);
      }
    } finally {
      if (mountedRef.current && requestId === memoryRequestIdRef.current) setMemoryBusy(false);
    }
  };

  const handleMemoryGlobe = () => {
    const memory = visit.memory;
    if (!memory) return;
    setGlobeFocusStationId(memory.find.stationId);
    setActiveSection('globe');
  };

  const openSource = (selected: StationLite) => {
    setSourceFind(null);
    setSource(selected);
  };

  const ai = isAiAssistantEnabled();
  const latestFind = !visit.memory ? visit.finds[0] ?? null : null;
  const latestFindSource = latestFind ? knownStations.find((s) => s.stationuuid === latestFind.stationId) : undefined;

  return (
    <div className="calm-home calm-journal calm-home-v2" data-calm-home>
      {source && (
        <CalmSourceSheet
          station={source}
          onClose={() => {
            setSource(null);
            setSourceFind(null);
          }}
          onPlayIntent={() => {
            if (sourceFind) reportFindAction(sourceFind, 'station', 'home');
          }}
          onPlay={(s) => {
            const queuedIndex = queue.items.findIndex((item) => item.stationuuid === s.stationuuid);
            if (queuedIndex >= 0) queue.playAtIndex(queuedIndex);
            else onPlay(s, [s], 'home-source');
          }}
        />
      )}
      {pickerModal}

      <header className="calm-journal-heading">
        <h1>RadioAtlas</h1>
        <div>
          <button
            className="calm-search-pill calm-glass"
            data-calm-search-trigger
            aria-label={t('journal.search')}
            onClick={() => onSearch('')}
          >
            <Icon d="M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0" />
            <span>{t('journal.search')}</span>
          </button>
          {trackHistory.length > 0 && (
            <button
              className="calm-finds-pill calm-glass"
              data-calm-finds-jump
              aria-label={`${t('journal.findsTitle')}: ${trackHistory.length}`}
              onClick={() => openLibraryTab('tracks')}
            >
              <Icon d="M6 3h12v18l-6-4-6 4V3Z" />
              <span>{trackHistory.length}</span>
            </button>
          )}
          <button
            className="calm-icon calm-glass"
            aria-label={t('journal.appearance')}
            onClick={() => setSkinLabOpen(true)}
          >
            <Icon d="M12 3a9 9 0 1 0 0 18c3 0 1-3 3-4s6 1 6-5a9 9 0 0 0-9-9M7 8h.01M12 6h.01M17 9h.01M6 13h.01" />
          </button>
        </div>
      </header>

      <div className="calm-home-stage-grid">
        <CalmDiscoveryStage
          station={offer}
          status={listenerStatus}
          statusLabel={listenerStatusLabel}
          country={localizedCountry(offer, locale)}
          details={exactStationGenreLabel(offer, t, locale)}
          track={liveTrack}
          trackSaved={liveTrackSaved}
          trackServiceLabel={preferredShortLabel ? t('journal.openTrackInNamed', { service: preferredShortLabel }) : undefined}
          favorite={isFavorite(offer.stationuuid)}
          isPlaying={onAir}
          canRetry={listenerStatus === 'error'}
          nextStations={stageNext}
          hasNext={stageHasNext}
          hasPrevious={canGoPrevious}
          canDiscover={visit.pool.some((item) => item.stationuuid !== offer.stationuuid)}
          onPlay={() => {
            if (listenerStatus === 'buffering') return;
            if (onAir) {
              void player.toggle();
              return;
            }
            if (listenerStatus === 'error' && queueOwnsListener) {
              queue.playAtIndex(queueIndex);
              return;
            }
            if (!listener || !queueOwnsListener) {
              startHomeDeck(listener ?? visit.station);
              return;
            }
            void player.toggle();
          }}
          onNext={() => {
            if (!stageHasNext) {
              openNewDeck();
              return;
            }
            if (queueOwnsListener) {
              playNext();
              return;
            }
            startHomeDeck(stageDeck[stageIndex + 1]);
          }}
          onPrevious={() => {
            if (!canGoPrevious) return;
            if (queueOwnsListener) playPrevious();
            else startHomeDeck(stageDeck[stageIndex - 1]);
          }}
          onToggleFavorite={() => toggleFavorite(offer)}
          onDiscover={openNewDeck}
          onSource={() => openSource(offer)}
          onCatchTrack={() => {
            void copyTrack();
          }}
          onOpenTrackService={() =>
            openTrackInService(liveTrack, {
              onBeforeOpen: () => {
                if (!liveTrackSaved) void copyTrack();
              }
            })
          }
        />

        <div className="calm-home-side">
        <section className="calm-home-trio" data-home-trio aria-label={t('journal.otherStations')}>
          <div className="calm-home-trio-head">
            <h2>{t('journal.otherStations')}</h2>
            <button
              type="button"
              className="calm-text calm-home-all-genres"
              data-calm-all-genres
              onClick={openSearchGenres}
            >
              <span>{t('journal.genresAll')}</span>
              <Icon d={ARROW} />
            </button>
          </div>

          <div className="calm-home-trio-list">
            {trio.map((s, index) => {
              const name = normalizeStationName(s.name);
              const meta = [localizedCountry(s, locale), exactStationGenreLabel(s, t, locale)].filter(Boolean).join(' · ');
              const current = listener?.stationuuid === s.stationuuid;
              const rowPlaying = current && player.isPlaying && !player.pending;
              return (
                <article
                  key={s.stationuuid}
                  className="calm-trio-row"
                  data-home-trio-row={s.stationuuid}
                  data-current={current || undefined}
                >
                  <span className="calm-trio-num" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    className="calm-trio-info"
                    data-home-trio-info
                    onClick={() => openSource(s)}
                    aria-label={t('journal.sourceOpen', { name })}
                  >
                    <StationArtwork station={s} size="sm" className="calm-trio-art" />
                    <span className="calm-trio-copy">
                      <strong>{name}</strong>
                      {meta && <small>{meta}</small>}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="calm-trio-play"
                    data-home-trio-play
                    aria-label={rowPlaying ? t('common.pause') : t('journal.playStation', { name })}
                    onClick={() => {
                      if (current && player.status !== 'error') void player.toggle();
                      else onPlay(s, [s, ...visit.pool.filter((item) => item.stationuuid !== s.stationuuid)], 'home-trio');
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      {rowPlaying ? <path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" /> : <path d="M8 5v14l11-7L8 5Z" />}
                    </svg>
                  </button>
                </article>
              );
            })}
          </div>

          {visit.pool.length > 4 && (
            <button
              type="button"
              className="calm-home-other-three"
              data-home-other-three
              onClick={() => {
                setTrioExcludeId(offer.stationuuid);
                setTrioOffset((n) => n + 1);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={REFRESH} />
              </svg>
              <span>{t('journal.otherThree')}</span>
            </button>
          )}
        </section>
        {ai && (
          <div className="calm-welcome calm-home-lira-quiet" data-calm-lira-context>
            <button type="button" className="calm-lira-line" onClick={() => requestChat()} data-calm-lira>
              <span className="calm-lira-face" aria-hidden="true"><CalmLiraFace /></span>
              <span>
                <strong>{t('journal.liraName')}</strong>
                <span>{t('journal.liraLine')}</span>
              </span>
            </button>
          </div>
        )}
        </div>
      </div>

      {visit.memory && (
        <HomeMemoryCard
          memory={visit.memory}
          isPlaying={player.current?.stationuuid === visit.memory.find.stationId && player.isPlaying && !player.pending}
          busy={memoryBusy}
          error={memoryError}
          trackServiceLabel={preferredShortLabel ? t('journal.openTrackInNamed', { service: preferredShortLabel }) : undefined}
          onListen={() => {
            void handleMemoryListen();
          }}
          onShowOnGlobe={handleMemoryGlobe}
          onFindTrack={
            cleanTrackQuery(visit.memory.find.track)
              ? () =>
                  openTrackInService(visit.memory!.find.track, {
                    onOpen: () => reportFindAction(visit.memory!.find, 'service', 'home')
                  })
              : undefined
          }
        />
      )}

      {latestFind && (
        <section className="calm-home-personal-row" data-calm-personal>
          <div className="calm-home-trio-head">
            <h2>{t('journal.findsTitle')}</h2>
            <button type="button" className="calm-text" onClick={() => openLibraryTab('tracks')}>
              <span>{t('journal.findsAll')}</span>
              <Icon d={ARROW} />
            </button>
          </div>
          <article className="calm-saved-find" data-home-find={latestFind.id}>
            <Icon d="M6 3h12v18l-6-4-6 4V3Z" />
            <div className="calm-saved-find-copy">
              <strong>{latestFind.track}</strong>
              <small>
                {latestFind.stationName}
                {latestFindSource && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      className="calm-saved-find-source-btn"
                      onClick={() => {
                        setSourceFind(latestFind);
                        setSource(latestFindSource);
                      }}
                    >
                      {t('journal.backToSource')}
                    </button>
                  </>
                )}
              </small>
            </div>
            <button
              type="button"
              className="calm-saved-find-open"
              data-home-find-open={latestFind.id}
              onClick={() => openTrackInService(latestFind.track, { onOpen: () => reportFindAction(latestFind, 'service', 'home') })}
            >
              <span>{preferredShortLabel || t('finds.postcardFind')}</span>
              <Icon d="M7 17L17 7M9 7h8v8" />
            </button>
          </article>
        </section>
      )}
    </div>
  );
}
