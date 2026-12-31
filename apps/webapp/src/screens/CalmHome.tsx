import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StationLite } from '../types';
import type { CatalogMoodRail, CatalogSpotlight } from '../domain/contracts';
import { useCatalog } from '../state/CatalogContext';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import { useLocale } from '../state/LocaleContext';
import { isAiAssistantEnabled } from '../lib/aiChat';
import { normalizeStationName } from '../lib/stationUtils';
import { stationGenreFamily } from '../lib/stationGenre';
import { isMusicShowcaseStation, scoreMusicShowcaseStation } from '../lib/musicShowcaseFilter';
import { exactStationGenreLabel, pickHomeTrio } from '../lib/homeTrio';
import { liraOpeningStations } from '../lib/liraOpening';
import { localizedCountry } from '../lib/countryName';
import { resolvePlaceClock } from '../lib/placeClock';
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

// Rich 9-block Home in the Braun Studio / Field Instrument / Nocturne Vinyl mix:
// Clean first screen (turntable + 3 fast switches + Lira note), followed by
// distinct editorial/instrument shelves built from real catalog data.
// All shelves freeze for the visit: play, save, and capture never reshuffle.

type Props = {
  station: StationLite;
  stations: StationLite[];
  discoveryStations: StationLite[];
  moodRails: CatalogMoodRail[];
  topVoted?: StationLite[];
  aroundTheWorld?: CatalogSpotlight | null;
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

type CountryGroup = {
  key: string;
  label: string;
  lat: number | null;
  lon: number | null;
  stations: StationLite[];
};

const HOME_GENRE_IDS = [
  'electronic', 'drumAndBass', 'rock', 'hipHop',
  'jazz', 'ambient', 'indie', 'metal',
  'bossaNova', 'synthwave', 'folk', 'classical'
] as const;

const DECADES: ReadonlyArray<{ id: string; labelRu: string; labelEn: string; query: string; rx: RegExp }> = [
  { id: '60s', labelRu: '60-е', labelEn: '60s', query: '60s', rx: /\b(60s|196\d|sixties|60-е)\b/i },
  { id: '70s', labelRu: '70-е', labelEn: '70s', query: '70s', rx: /\b(70s|197\d|seventies|70-е)\b/i },
  { id: '80s', labelRu: '80-е', labelEn: '80s', query: '80s', rx: /\b(80s|198\d|eighties|80-е)\b/i },
  { id: '90s', labelRu: '90-е', labelEn: '90s', query: '90s', rx: /\b(90s|199\d|nineties|90-е)\b/i },
  { id: '00s', labelRu: '00-е', labelEn: '00s', query: '2000s', rx: /\b(00s|2000s|200\d|noughties|00-е)\b/i },
  { id: '10s', labelRu: '10-е', labelEn: '10s', query: '2010s', rx: /\b(10s|2010s|201\d|10-е)\b/i }
];

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);
const ARROW = 'M5 12h14M14 7l5 5-5 5';
const REFRESH = 'M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5';

const dedupe = (list: StationLite[]) => [...new Map(list.map((s) => [s.stationuuid, s])).values()];

const projectPin = (lat: number | null, lon: number | null): { x: number; y: number } | null => {
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) < 0.001 && Math.abs(lon) < 0.001) return null;
  const x = Math.max(8, Math.min(292, ((lon + 180) / 360) * 300));
  const y = Math.max(8, Math.min(112, ((90 - lat) / 180) * 120));
  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
};

export function CalmHome({
  station,
  stations,
  discoveryStations,
  topVoted = [],
  aroundTheWorld = null,
  onPlay,
  onSearch
}: Props) {
  const { t, locale } = useLocale();
  const isRu = locale.toLowerCase().startsWith('ru');
  const { fetchStationById } = useCatalog();
  const { player, nowPlaying, nowPlayingStatus, copyTrack, queue, playNext, playPrevious, playStation } = usePlayback();
  const { trackHistory, knownStations, favorites, playbackHistory, isStationHiddenFromRecommendations, isFavorite, toggleFavorite } = useLibrary();
  const { setActiveSection, openLibraryTab, homeState, setGlobeFocusStationId, setSkinLabOpen, requestChat, openSearchGenres } = useShell();
  const { preferredShortLabel, openTrackInService, pickerModal } = useTrackServiceOpener();
  const [discovery] = useState(() => resumeDiscovery(homeState.sessionSeed));
  const [trioOffset, setTrioOffset] = useState(() => discovery.trioOffset ?? 0);
  const [selectedCountry, setSelectedCountry] = useState('');
  const [selectedDecade, setSelectedDecade] = useState('80s');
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

  // Frozen for the visit: play, save, and capture never reshuffle Home.
  const [visit] = useState(() => {
    const basePool = dedupe([station, ...stations, ...discoveryStations, ...topVoted, ...(aroundTheWorld?.stations || [])])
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
    const leadStation = pool[0] ?? station;

    // Block 3: Continue listening (real user history, excluding current hero)
    const recentStations = dedupe(
      playbackHistory
        .slice()
        .reverse()
        .filter((item) => item.stationuuid !== leadStation.stationuuid && !isStationHiddenFromRecommendations(item.stationuuid))
    ).slice(0, 4);

    // Block 4: Popular now (real topVoted list first, fallback to pool)
    const popularSource = topVoted.filter((s) => s.lastcheckok !== 0 && !isStationHiddenFromRecommendations(s.stationuuid));
    const popularStations = dedupe(
      (popularSource.length >= 3 ? popularSource : pool).filter((item) => item.stationuuid !== leadStation.stationuuid)
    ).slice(0, 6);

    // Block 5: Radio by country (grouped from real stations in pool)
    const byCountry = new Map<string, StationLite[]>();
    for (const item of pool) {
      const rawCountry = (item.country || '').trim();
      if (!rawCountry) continue;
      const bucket = byCountry.get(rawCountry) ?? [];
      bucket.push(item);
      byCountry.set(rawCountry, bucket);
    }
    const countryGroups: CountryGroup[] = [...byCountry.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 6)
      .map(([rawCountry, list]) => {
        const withGeo = list.find((s) => typeof s.geo_lat === 'number' && typeof s.geo_long === 'number' && (Math.abs(s.geo_lat) > 0.001 || Math.abs(s.geo_long) > 0.001));
        return {
          key: rawCountry,
          label: localizedCountry(list[0], locale) || rawCountry,
          lat: withGeo?.geo_lat ?? null,
          lon: withGeo?.geo_long ?? null,
          stations: list.slice(0, 3)
        };
      });

    // Block 9: Contrasting Lira picks (2 distinct genre families)
    const liraPicks = liraOpeningStations(null, pool.filter((item) => item.stationuuid !== leadStation.stationuuid));

    return {
      station: leadStation,
      pool,
      trioFavorites: favorites,
      trioHistory: playbackHistory,
      recentStations,
      popularStations,
      countryGroups,
      liraPicks,
      finds: trackHistory.slice(0, 1),
      memory: pickHomeMemory({ trackHistory, knownStations, sessionSeed: homeState.sessionSeed, locale })
    };
  });
  const [trioExcludeId, setTrioExcludeId] = useState(() => visit.station.stationuuid);

  const activeCountryGroup =
    visit.countryGroups.find((g) => g.key === selectedCountry) ?? visit.countryGroups[0] ?? null;

  const activeCountryClock = useMemo(() => {
    if (!activeCountryGroup || activeCountryGroup.lat === null || activeCountryGroup.lon === null) return null;
    const sample = activeCountryGroup.stations[0];
    return resolvePlaceClock({
      lat: activeCountryGroup.lat,
      lon: activeCountryGroup.lon,
      country: activeCountryGroup.key,
      state: sample?.state,
      locale
    });
  }, [activeCountryGroup, locale]);

  const activeDecadeSpec = DECADES.find((d) => d.id === selectedDecade) ?? DECADES[2];
  const decadeStations = useMemo(
    () =>
      visit.pool
        .filter((item) => activeDecadeSpec.rx.test(`${item.tags || ''} ${item.name || ''}`))
        .slice(0, 3),
    [activeDecadeSpec, visit.pool]
  );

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

  const toggleOrPlay = (s: StationLite, list: StationLite[], sourceId: string) => {
    const current = listener?.stationuuid === s.stationuuid;
    if (current && player.status !== 'error') void player.toggle();
    else onPlay(s, list, sourceId);
  };

  const ai = isAiAssistantEnabled();
  const latestFind = !visit.memory ? visit.finds[0] ?? null : null;
  const latestFindSource = latestFind ? knownStations.find((s) => s.stationuuid === latestFind.stationId) : undefined;
  const offerCountry = localizedCountry(offer, locale);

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

      {/* BLOCK 1 + 2: Turntable Receiver & Three Fast Switches */}
      <div className="calm-home-stage-grid">
        <CalmDiscoveryStage
          station={offer}
          status={listenerStatus}
          statusLabel={listenerStatusLabel}
          country={offerCountry}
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
                      className={`calm-trio-play${rowPlaying ? ' is-playing' : ''}`}
                      data-home-trio-play
                      aria-label={rowPlaying ? t('common.pause') : t('journal.playStation', { name })}
                      onClick={() =>
                        toggleOrPlay(s, [s, ...visit.pool.filter((item) => item.stationuuid !== s.stationuuid)], 'home-trio')
                      }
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

      {/* BLOCK 3: Continue listening (horizontal sleeve shelf) */}
      {visit.recentStations.length > 0 && (
        <section className="calm-home-section" data-home-recent aria-label={t('journal.continueListening')}>
          <div className="calm-home-trio-head">
            <h2>{t('journal.continueListening')}</h2>
            <button type="button" className="calm-text calm-home-section-link" onClick={() => openLibraryTab('recent')}>
              <span>{t('journal.recentAll')}</span>
              <Icon d={ARROW} />
            </button>
          </div>
          <div className="calm-sleeve-rail">
            {visit.recentStations.map((s) => {
              const name = normalizeStationName(s.name);
              const meta = [localizedCountry(s, locale), exactStationGenreLabel(s, t, locale)].filter(Boolean).join(' · ');
              return (
                <button
                  key={s.stationuuid}
                  type="button"
                  className="calm-sleeve-card"
                  onClick={() => toggleOrPlay(s, visit.recentStations, 'home-recent')}
                >
                  <StationArtwork station={s} size="card" className="calm-sleeve-art" />
                  <strong>{name}</strong>
                  {meta && <small>{meta}</small>}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* BLOCK 4: What's popular now (tight 2-column broadcast chart) */}
      {visit.popularStations.length >= 2 && (
        <section className="calm-home-section" data-home-popular aria-label={t('journal.popularNow')}>
          <div className="calm-home-trio-head">
            <h2>{t('journal.popularNow')}</h2>
            <button type="button" className="calm-text calm-home-section-link" onClick={() => onSearch('')}>
              <span>{t('journal.popularChart')}</span>
              <Icon d={ARROW} />
            </button>
          </div>
          <div className="calm-chart-grid">
            {visit.popularStations.map((s, idx) => {
              const name = normalizeStationName(s.name);
              const meta = [localizedCountry(s, locale), exactStationGenreLabel(s, t, locale)].filter(Boolean).join(' · ');
              const current = listener?.stationuuid === s.stationuuid;
              const rowPlaying = current && player.isPlaying && !player.pending;
              return (
                <div key={s.stationuuid} className="calm-chart-row">
                  <span className="calm-chart-rank" aria-hidden="true">{idx + 1}</span>
                  <button
                    type="button"
                    className="calm-chart-info"
                    onClick={() => openSource(s)}
                    aria-label={t('journal.sourceOpen', { name })}
                  >
                    <StationArtwork station={s} size="sm" className="calm-chart-art" />
                    <span className="calm-chart-copy">
                      <strong>{name}</strong>
                      {meta && <small>{meta}</small>}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`calm-trio-play${rowPlaying ? ' is-playing' : ''}`}
                    aria-label={rowPlaying ? t('common.pause') : t('journal.playStation', { name })}
                    onClick={() => toggleOrPlay(s, visit.popularStations, 'home-popular')}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      {rowPlaying ? <path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" /> : <path d="M8 5v14l11-7L8 5Z" />}
                    </svg>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* BLOCK 5: Radio by country (dark obsidian geography showcase) */}
      {visit.countryGroups.length > 0 && activeCountryGroup && (
        <section className="calm-home-geo" data-home-countries aria-label={t('journal.radioByCountry')}>
          <div className="calm-home-geo-visual">
            <div className="calm-home-geo-head">
              <h2>{t('journal.radioByCountry')}</h2>
              {activeCountryClock && (
                <span className="calm-home-geo-clock">
                  {activeCountryClock.approximate ? `~${activeCountryClock.time}` : activeCountryClock.time}
                </span>
              )}
            </div>
            <svg className="calm-home-map-svg" viewBox="0 0 300 120" aria-hidden="true">
              <line x1="0" y1="60" x2="300" y2="60" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
              <line x1="75" y1="0" x2="75" y2="120" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
              <line x1="150" y1="0" x2="150" y2="120" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
              <line x1="225" y1="0" x2="225" y2="120" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
              <path d="M22 22 C36 16, 62 15, 84 22 C92 26, 98 36, 92 44 C82 50, 74 58, 68 68 C62 72, 54 70, 50 62 C44 58, 36 50, 30 40 C20 34, 18 28, 22 22 Z" fill="#2b2d34" />
              <path d="M78 72 C90 70, 108 78, 114 90 C110 100, 102 112, 92 114 C86 106, 82 94, 78 84 Z" fill="#2b2d34" />
              <path d="M132 24 C144 20, 158 22, 166 30 C164 40, 154 46, 142 46 C134 44, 128 36, 132 24 Z" fill="#2b2d34" />
              <path d="M134 52 C148 50, 166 56, 172 68 C168 82, 160 98, 150 102 C142 94, 138 80, 134 68 Z" fill="#2b2d34" />
              <path d="M168 20 C194 14, 232 16, 258 26 C264 36, 254 50, 240 58 C228 66, 212 68, 198 62 C186 58, 176 50, 168 42 Z" fill="#2b2d34" />
              <path d="M228 84 C244 80, 260 84, 266 94 C260 104, 244 106, 232 100 Z" fill="#2b2d34" />
              {visit.countryGroups.map((group) => {
                const pin = projectPin(group.lat, group.lon);
                if (!pin) return null;
                const active = group.key === activeCountryGroup.key;
                return (
                  <g key={group.key}>
                    {active && <circle cx={pin.x} cy={pin.y} r="7.5" fill="var(--geo-pin-accent, #d9381e)" opacity="0.28" />}
                    <circle
                      cx={pin.x}
                      cy={pin.y}
                      r={active ? 3.8 : 2.5}
                      fill={active ? 'var(--geo-pin-accent, #d9381e)' : '#dcd8cf'}
                    />
                  </g>
                );
              })}
            </svg>
            <div className="calm-home-country-pills" role="group" aria-label={t('journal.radioByCountry')}>
              {visit.countryGroups.map((group) => (
                <button
                  key={group.key}
                  type="button"
                  className={`calm-country-pill${group.key === activeCountryGroup.key ? ' is-active' : ''}`}
                  aria-pressed={group.key === activeCountryGroup.key}
                  onClick={() => setSelectedCountry(group.key)}
                >
                  {group.label}
                </button>
              ))}
            </div>
          </div>

          <div className="calm-home-geo-side">
            <div className="calm-home-geo-list">
              {activeCountryGroup.stations.map((s) => {
                const name = normalizeStationName(s.name);
                const genre = exactStationGenreLabel(s, t, locale);
                const current = listener?.stationuuid === s.stationuuid;
                const rowPlaying = current && player.isPlaying && !player.pending;
                return (
                  <div key={s.stationuuid} className="calm-geo-row">
                    <button type="button" className="calm-geo-info" onClick={() => openSource(s)}>
                      <strong>{name}</strong>
                      {genre && <small>{genre}</small>}
                    </button>
                    <button
                      type="button"
                      className={`calm-geo-play${rowPlaying ? ' is-playing' : ''}`}
                      aria-label={rowPlaying ? t('common.pause') : t('journal.playStation', { name })}
                      onClick={() => toggleOrPlay(s, activeCountryGroup.stations, 'home-country')}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        {rowPlaying ? <path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" /> : <path d="M8 5v14l11-7L8 5Z" />}
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="calm-geo-globe-link"
              onClick={() => {
                if (activeCountryGroup.stations[0]) setGlobeFocusStationId(activeCountryGroup.stations[0].stationuuid);
                setActiveSection('globe');
              }}
            >
              <span>{t('journal.openGlobe')}</span>
              <Icon d={ARROW} />
            </button>
          </div>
        </section>
      )}

      {/* BLOCK 6: Genres navigator */}
      <section className="calm-home-section" data-home-genres aria-label={t('journal.genresNav')}>
        <div className="calm-home-trio-head">
          <h2>{t('journal.genresNav')}</h2>
          <button type="button" className="calm-text calm-home-section-link" onClick={openSearchGenres}>
            <span>{t('journal.genresAll')}</span>
            <Icon d={ARROW} />
          </button>
        </div>
        <div className="calm-home-genres-grid">
          {HOME_GENRE_IDS.map((genreId) => {
            const label = t(`genre.${genreId}`);
            return (
              <button
                key={genreId}
                type="button"
                className="calm-home-genre-chip"
                onClick={() => onSearch(label)}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* BLOCK 7: By decades (tactile frequency scale) */}
      <section className="calm-home-section" data-home-decades aria-label={t('journal.byDecades')}>
        <div className="calm-home-trio-head">
          <h2>{t('journal.byDecades')}</h2>
          <span className="calm-home-decade-readout">{isRu ? activeDecadeSpec.labelRu : activeDecadeSpec.labelEn}</span>
        </div>
        <div className="calm-decades-bar" role="group" aria-label={t('journal.byDecades')}>
          {DECADES.map((decade) => {
            const active = decade.id === selectedDecade;
            return (
              <button
                key={decade.id}
                type="button"
                className={`calm-decade-key${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => setSelectedDecade(decade.id)}
              >
                {isRu ? decade.labelRu : decade.labelEn}
              </button>
            );
          })}
        </div>
        {decadeStations.length > 0 ? (
          <div className="calm-decade-strip">
            {decadeStations.map((s) => {
              const name = normalizeStationName(s.name);
              const meta = [localizedCountry(s, locale), exactStationGenreLabel(s, t, locale)].filter(Boolean).join(' · ');
              const current = listener?.stationuuid === s.stationuuid;
              const rowPlaying = current && player.isPlaying && !player.pending;
              return (
                <div key={s.stationuuid} className="calm-decade-item">
                  <button type="button" className="calm-decade-info" onClick={() => openSource(s)}>
                    <strong>{name}</strong>
                    {meta && <small>{meta}</small>}
                  </button>
                  <button
                    type="button"
                    className={`calm-trio-play${rowPlaying ? ' is-playing' : ''}`}
                    aria-label={rowPlaying ? t('common.pause') : t('journal.playStation', { name })}
                    onClick={() => toggleOrPlay(s, decadeStations, 'home-decade')}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      {rowPlaying ? <path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" /> : <path d="M8 5v14l11-7L8 5Z" />}
                    </svg>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="calm-decade-empty">
            {t('journal.decadeEmpty', { decade: isRu ? activeDecadeSpec.labelRu : activeDecadeSpec.labelEn })}
          </p>
        )}
        {decadeStations.length < 3 && (
          <button
            type="button"
            className="calm-home-other-three calm-decade-search-btn"
            onClick={() => onSearch(activeDecadeSpec.query)}
          >
            <span>{t('journal.searchDecade', { decade: isRu ? activeDecadeSpec.labelRu : activeDecadeSpec.labelEn })}</span>
            <Icon d={ARROW} />
          </button>
        )}
      </section>

      {/* BLOCK 8 + 9: Finds memory & Lira editorial recommendations */}
      <div className={`calm-home-lower-pair${(visit.memory || latestFind) && ai && visit.liraPicks.length ? ' is-split' : ''}`}>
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
              <button type="button" className="calm-text calm-home-section-link" onClick={() => openLibraryTab('tracks')}>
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

        {ai && visit.liraPicks.length > 0 && (
          <section className="calm-home-section calm-home-lira-picks" data-home-lira-picks aria-label={t('journal.liraPicksTitle')}>
            <div className="calm-home-trio-head">
              <h2>{t('journal.liraPicksTitle')}</h2>
              <button type="button" className="calm-text calm-home-section-link" onClick={() => requestChat()}>
                <span>{t('journal.liraOpenChat')}</span>
                <Icon d={ARROW} />
              </button>
            </div>
            <div className="calm-lira-picks-list">
              {visit.liraPicks.map((s) => {
                const name = normalizeStationName(s.name);
                const meta = [localizedCountry(s, locale), exactStationGenreLabel(s, t, locale)].filter(Boolean).join(' · ');
                const current = listener?.stationuuid === s.stationuuid;
                const rowPlaying = current && player.isPlaying && !player.pending;
                return (
                  <div key={s.stationuuid} className="calm-lira-pick-row">
                    <button type="button" className="calm-geo-info" onClick={() => openSource(s)}>
                      <strong>{name}</strong>
                      {meta && <small>{meta}</small>}
                    </button>
                    <button
                      type="button"
                      className={`calm-trio-play${rowPlaying ? ' is-playing' : ''}`}
                      aria-label={rowPlaying ? t('common.pause') : t('journal.playStation', { name })}
                      onClick={() => toggleOrPlay(s, visit.liraPicks, 'home-lira-picks')}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        {rowPlaying ? <path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" /> : <path d="M8 5v14l11-7L8 5Z" />}
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="calm-lira-prompts">
              <button
                type="button"
                className="calm-lira-prompt-chip"
                onClick={() => requestChat(t('journal.liraSimilarPrompt', { name: normalizeStationName(offer.name) }), offer)}
              >
                {t('journal.liraSimilarPrompt', { name: normalizeStationName(offer.name) })}
              </button>
              {offerCountry && (
                <button
                  type="button"
                  className="calm-lira-prompt-chip"
                  onClick={() => requestChat(t('journal.liraCountryPrompt', { country: offerCountry }))}
                >
                  {t('journal.liraCountryPrompt', { country: offerCountry })}
                </button>
              )}
              <button
                type="button"
                className="calm-lira-prompt-chip"
                onClick={() => requestChat(t('journal.liraSurprisePrompt'))}
              >
                {t('journal.liraSurprisePrompt')}
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
